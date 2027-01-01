from django.shortcuts import get_object_or_404
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.core.cache import cache
from django.core.files.storage import default_storage
from django.db import connection
from django.db.models import Count, Prefetch, Q
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, parser_classes, authentication_classes
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.authentication import SessionAuthentication

class CsrfExemptSessionAuthentication(SessionAuthentication):
    def enforce_csrf(self, request):
        return  # Disable CSRF verification for API sessions

from core.models import (
    Department, Profile, Faculty, Notice, Download, IndustrialVisit, Placement, ActivityLog, ContactMessage, ExpertLecture, CoCurricularActivity, ExtracurricularActivity, Student, DepartmentDocument, DepartmentUpdate,
    AlumniTalk, AcademicTopper, MOU
)
from core.serializers import (
    UserSerializer, DepartmentSerializer, FacultySerializer, NoticeSerializer, DownloadSerializer, IndustrialVisitSerializer, PlacementSerializer, 
    ActivityLogSerializer, ContactMessageSerializer, ExpertLectureSerializer, CoCurricularActivitySerializer, ExtracurricularActivitySerializer, StudentSerializer, DepartmentDocumentSerializer, DepartmentUpdateSerializer,
    AlumniTalkSerializer, AcademicTopperSerializer, MOUSerializer
)

PORTAL_CACHE_TTL = 45

def _get_current_academic_year(ref_date=None):
    from datetime import date as _date
    d = ref_date or timezone.localdate()
    start_year = d.year if d.month >= 6 else (d.year - 1)
    return f"{start_year}-{str((start_year + 1) % 100).zfill(2)}"

def _normalize_academic_year(val):
    if not val:
        return None
    import re
    s = str(val).strip()
    m = re.search(r'(20\d{2})\s*[-/]\s*(20)?(\d{2})', s)
    if m:
        return f"{m.group(1)}-{m.group(3)}"
    return s or None

def _media_url(val):
    if not val:
        return None
    s = str(val)
    if s.startswith('http://') or s.startswith('https://') or s.startswith('/media/'):
        return s
    return default_storage.url(s)

def _set_public_cache_headers(resp, request, max_age=5, s_maxage=10):
    if request.user.is_authenticated:
        resp['Cache-Control'] = 'private, no-store'
    else:
        resp['Cache-Control'] = f'public, max-age={max_age}, s-maxage={s_maxage}, stale-while-revalidate=30'
    return resp

def _normalize_media_list(items, field_names):
    if not items:
        return []
    for item in items:
        for fn in field_names:
            item[fn] = _media_url(item.get(fn))
    return items

def _pg_fetch_department_detail(dept_id, is_authorized, academic_year):
    status_clause = "" if is_authorized else " AND t.status = 'APPROVED'"
    year_clause = " AND t.academic_year = %s" if academic_year else ""

    sql = f"""
    SELECT json_build_object(
        'department', (
            SELECT json_build_object(
                'id', d.id,
                'name', d.name,
                'code', d.code,
                'logo', d.logo,
                'banner', d.banner,
                'vision', d.vision,
                'mission', d.mission,
                'overview', d.overview,
                'established_year', d.established_year,
                'time_table_pdf', d.time_table_pdf,
                'academic_calendar_pdf', d.academic_calendar_pdf,
                'hod_name', COALESCE(
                    (SELECT f.name FROM core_faculty f WHERE f.department_id = %s AND f.status = 'APPROVED' AND f.is_hod = TRUE ORDER BY f.id DESC LIMIT 1),
                    (SELECT f.name FROM core_faculty f WHERE f.department_id = %s AND f.status = 'APPROVED' AND LOWER(f.designation) LIKE '%%hod%%' ORDER BY f.id DESC LIMIT 1)
                )
            )
            FROM core_department d WHERE d.id = %s
        ),
        'faculties', COALESCE((
            SELECT json_agg(row_data) FROM (
                SELECT t.id, d.code AS department_code, cb.username AS created_by_name, ab.username AS approved_by_name,
                       t.status, t.rejection_reason, t.created_at, t.name, t.designation, t.qualification,
                       t.experience, t.email, t.photo, t.is_hod, t.created_by_id AS created_by,
                       t.approved_by_id AS approved_by, t.department_id AS department
                FROM core_faculty t
                JOIN core_department d ON d.id = t.department_id
                LEFT JOIN auth_user cb ON cb.id = t.created_by_id
                LEFT JOIN auth_user ab ON ab.id = t.approved_by_id
                WHERE t.department_id = %s{status_clause}
                ORDER BY t.is_hod DESC, t.name ASC
            ) row_data
        ), '[]'::json),
        'notices', COALESCE((
            SELECT json_agg(row_data) FROM (
                SELECT t.id, t.title, t.content, t.date, t.file_attachment, t.is_active, t.department_id AS department
                FROM core_notice t
                WHERE t.department_id = %s AND t.is_active = TRUE
                ORDER BY t.date DESC
            ) row_data
        ), '[]'::json),
        'placements', COALESCE((
            SELECT json_agg(row_data) FROM (
                SELECT t.id, d.code AS department_code, cb.username AS created_by_name, ab.username AS approved_by_name,
                       t.status, t.rejection_reason, t.created_at, t.student_name, t.company_name, t.package,
                       t.photo, t.year, t.academic_year, t.created_by_id AS created_by,
                       t.approved_by_id AS approved_by, t.department_id AS department
                FROM core_placement t
                JOIN core_department d ON d.id = t.department_id
                LEFT JOIN auth_user cb ON cb.id = t.created_by_id
                LEFT JOIN auth_user ab ON ab.id = t.approved_by_id
                WHERE t.department_id = %s{status_clause}{year_clause}
                ORDER BY t.year DESC, t.student_name ASC
            ) row_data
        ), '[]'::json),
        'visits', COALESCE((
            SELECT json_agg(row_data) FROM (
                SELECT t.id, t.status, t.rejection_reason, t.created_at, t.date_of_visit, t.academic_year,
                       t.year_semester, t.name_of_industry, t.name_of_coordinator, t.no_of_beneficiary,
                       t.relevant_to_course, t.mapping_po_pso, t.photo, t.created_by_id AS created_by,
                       t.approved_by_id AS approved_by, t.department_id AS department
                FROM core_industrialvisit t
                WHERE t.department_id = %s{status_clause}{year_clause}
                ORDER BY t.date_of_visit DESC
            ) row_data
        ), '[]'::json),
        'downloads', COALESCE((
            SELECT json_agg(row_data) FROM (
                SELECT t.id,
                       CASE t.category
                           WHEN 'NOTES' THEN 'Notes'
                           WHEN 'SYLLABUS' THEN 'Syllabus'
                           WHEN 'PAPERS' THEN 'Previous Question Papers'
                           ELSE t.category
                       END AS category_display,
                       t.title, t.category, t.file, t.department_id AS department
                FROM core_download t
                WHERE t.department_id = %s
            ) row_data
        ), '[]'::json),
        'alumni_talks', COALESCE((
            SELECT json_agg(row_data) FROM (
                SELECT t.id, d.name AS department_name, cb.username AS created_by_name, ab.username AS approved_by_name,
                       t.status, t.rejection_reason, t.created_at, t.alumni_name, t.passout_batch,
                       t.designation_organization, t.date_of_talk, t.topic, t.target_audience,
                       t.number_of_students_attended, t.name_of_coordinator, t.academic_year, t.relevance_po_pso,
                       t.photo, t.created_by_id AS created_by, t.approved_by_id AS approved_by, t.department_id AS department
                FROM core_alumnitalk t
                JOIN core_department d ON d.id = t.department_id
                LEFT JOIN auth_user cb ON cb.id = t.created_by_id
                LEFT JOIN auth_user ab ON ab.id = t.approved_by_id
                WHERE t.department_id = %s{status_clause}{year_clause}
                ORDER BY t.date_of_talk DESC
            ) row_data
        ), '[]'::json),
        'toppers', COALESCE((
            SELECT json_agg(row_data) FROM (
                SELECT t.id, d.name AS department_name, cb.username AS created_by_name, ab.username AS approved_by_name,
                       t.status, t.rejection_reason, t.created_at, t.academic_year, t.exam_name, t.class_year,
                       t.rank, t.student_name, t.percentage, t.photo, t.created_by_id AS created_by,
                       t.approved_by_id AS approved_by, t.department_id AS department
                FROM core_academictopper t
                JOIN core_department d ON d.id = t.department_id
                LEFT JOIN auth_user cb ON cb.id = t.created_by_id
                LEFT JOIN auth_user ab ON ab.id = t.approved_by_id
                WHERE t.department_id = %s{status_clause}{year_clause}
                ORDER BY t.class_year ASC, t.rank ASC
            ) row_data
        ), '[]'::json),
        'mous', COALESCE((
            SELECT json_agg(row_data) FROM (
                SELECT t.id, d.name AS department_name, cb.username AS created_by_name, ab.username AS approved_by_name,
                       t.status, t.rejection_reason, t.created_at, t.academic_year, t.company_name, t.start_date,
                       t.end_date, t.validity_duration, t.objective_scope, t.created_by_id AS created_by,
                       t.approved_by_id AS approved_by, t.department_id AS department
                FROM core_mou t
                JOIN core_department d ON d.id = t.department_id
                LEFT JOIN auth_user cb ON cb.id = t.created_by_id
                LEFT JOIN auth_user ab ON ab.id = t.approved_by_id
                WHERE t.department_id = %s{status_clause}{year_clause}
                ORDER BY t.start_date DESC
            ) row_data
        ), '[]'::json)
    )
    """
    sql_params = [dept_id, dept_id, dept_id, dept_id, dept_id]
    for _ in range(2):
        sql_params.append(dept_id)
        if academic_year:
            sql_params.append(academic_year)
    sql_params.append(dept_id)
    for _ in range(3):
        sql_params.append(dept_id)
        if academic_year:
            sql_params.append(academic_year)

    with connection.cursor() as cursor:
        cursor.execute(sql, sql_params)
        payload = cursor.fetchone()[0]

    dept_obj = payload['department']
    for fn in ('logo', 'banner', 'time_table_pdf', 'academic_calendar_pdf'):
        dept_obj[fn] = _media_url(dept_obj.get(fn))
    _normalize_media_list(payload['faculties'], ('photo',))
    _normalize_media_list(payload['notices'], ('file_attachment',))
    _normalize_media_list(payload['placements'], ('photo',))
    _normalize_media_list(payload['visits'], ('photo',))
    _normalize_media_list(payload['downloads'], ('file',))
    _normalize_media_list(payload['alumni_talks'], ('photo',))
    _normalize_media_list(payload['toppers'], ('photo',))
    return payload

def _pg_fetch_department_activities(dept_id):
    sql = """
    SELECT json_build_object(
        'expert_lectures', COALESCE((
            SELECT json_agg(row_data) FROM (
                SELECT t.id, d.name AS department_name, cb.username AS created_by_name, t.status, t.rejection_reason,
                       t.created_at, t.academic_year, t.expert_name, t.expert_designation, t.expert_organization,
                       t.expert_contact, t.expert_email, t.date_of_lecture, t.topic, t.year_semester,
                       t.number_of_students_attended, t.name_of_coordinator, t.relevance_po_pso, t.photo,
                       t.created_by_id AS created_by, t.approved_by_id AS approved_by, t.department_id AS department
                FROM core_expertlecture t
                JOIN core_department d ON d.id = t.department_id
                LEFT JOIN auth_user cb ON cb.id = t.created_by_id
                WHERE t.department_id = %s AND t.status = 'APPROVED'
                ORDER BY t.id DESC
            ) row_data
        ), '[]'::json),
        'industrial_visits', COALESCE((
            SELECT json_agg(row_data) FROM (
                SELECT t.id, t.status, t.rejection_reason, t.created_at, t.date_of_visit, t.academic_year,
                       t.year_semester, t.name_of_industry, t.name_of_coordinator, t.no_of_beneficiary,
                       t.relevant_to_course, t.mapping_po_pso, t.photo, t.created_by_id AS created_by,
                       t.approved_by_id AS approved_by, t.department_id AS department
                FROM core_industrialvisit t
                WHERE t.department_id = %s AND t.status = 'APPROVED'
                ORDER BY t.id DESC
            ) row_data
        ), '[]'::json),
        'cocurricular', COALESCE((
            SELECT json_agg(row_data) FROM (
                SELECT t.id, d.name AS department_name, cb.username AS created_by_name, t.status, t.rejection_reason,
                       t.created_at, t.academic_year, t.date, t.type_of_activity, t.organizing_body,
                       t.participant_name, t.participant_enrollment_no, t.award_prize, t.relevance_po_pso, t.photo,
                       t.created_by_id AS created_by, t.approved_by_id AS approved_by, t.department_id AS department
                FROM core_cocurricularactivity t
                JOIN core_department d ON d.id = t.department_id
                LEFT JOIN auth_user cb ON cb.id = t.created_by_id
                WHERE t.department_id = %s AND t.status = 'APPROVED'
                ORDER BY t.id DESC
            ) row_data
        ), '[]'::json),
        'extracurricular', COALESCE((
            SELECT json_agg(row_data) FROM (
                SELECT t.id, d.name AS department_name, cb.username AS created_by_name, t.status, t.rejection_reason,
                       t.created_at, t.academic_year, t.date, t.type_of_activity, t.organizing_body,
                       t.participant_name, t.participant_enrollment_no, t.award_prize, t.relevance_po_pso,
                       t.student_id AS student, t.award_prize_details, t.photo,
                       t.created_by_id AS created_by, t.approved_by_id AS approved_by, t.department_id AS department
                FROM core_extracurricularactivity t
                JOIN core_department d ON d.id = t.department_id
                LEFT JOIN auth_user cb ON cb.id = t.created_by_id
                WHERE t.department_id = %s AND t.status = 'APPROVED'
                ORDER BY t.id DESC
            ) row_data
        ), '[]'::json),
        'alumni_talks', COALESCE((
            SELECT json_agg(row_data) FROM (
                SELECT t.id, d.name AS department_name, cb.username AS created_by_name, ab.username AS approved_by_name,
                       t.status, t.rejection_reason, t.created_at, t.alumni_name, t.passout_batch,
                       t.designation_organization, t.date_of_talk, t.topic, t.target_audience,
                       t.number_of_students_attended, t.name_of_coordinator, t.academic_year, t.relevance_po_pso,
                       t.photo, t.created_by_id AS created_by, t.approved_by_id AS approved_by, t.department_id AS department
                FROM core_alumnitalk t
                JOIN core_department d ON d.id = t.department_id
                LEFT JOIN auth_user cb ON cb.id = t.created_by_id
                LEFT JOIN auth_user ab ON ab.id = t.approved_by_id
                WHERE t.department_id = %s AND t.status = 'APPROVED'
                ORDER BY t.id DESC
            ) row_data
        ), '[]'::json)
    )
    """
    with connection.cursor() as cursor:
        cursor.execute(sql, [dept_id, dept_id, dept_id, dept_id, dept_id])
        payload = cursor.fetchone()[0]
    for key in ('expert_lectures', 'industrial_visits', 'cocurricular', 'extracurricular', 'alumni_talks'):
        _normalize_media_list(payload[key], ('photo',))
    return payload

def get_portal_cache_version():
    ver = cache.get('portal_cache_ver')
    if ver is None:
        ver = 1
        cache.set('portal_cache_ver', ver, timeout=None)
    return ver

def bump_portal_cache():
    ver = cache.get('portal_cache_ver') or 1
    cache.set('portal_cache_ver', int(ver) + 1, timeout=None)

# Helper function to log activities
def log_user_action(user, action):
    bump_portal_cache()
    if user.is_authenticated:
        ActivityLog.objects.create(user=user, action=action)

# Helper function to check role permissions
def is_super_admin(user):
    return user.is_authenticated and (user.is_superuser or (hasattr(user, 'profile') and user.profile.role in ['SUPER_ADMIN', 'MAIN_ADMIN', 'PRINCIPAL']))

def get_target_department(request):
    dept_id = request.headers.get('X-Department-Id') or request.data.get('department_id')
    if dept_id and is_super_admin(request.user):
        from django.shortcuts import get_object_or_404
        return get_object_or_404(Department, id=dept_id)
    return request.user.profile.department

def is_staff_for_dept(user, dept_id):
    if not user.is_authenticated:
        return False
    if is_super_admin(user):
        return True
    try:
        profile = user.profile
        return profile.role in ['STAFF', 'EDITOR', 'HOD'] and profile.department_id == int(dept_id)
    except (Profile.DoesNotExist, TypeError, ValueError):
        return False

# ==========================================
# AUTHENTICATION APIS
# ==========================================

@api_view(['POST'])
@permission_classes([AllowAny])
def api_login(request):
    username = request.data.get('username')
    password = request.data.get('password')
    user = authenticate(request, username=username, password=password)
    
    if user is not None:
        login(request, user)
        # Ensure profile exists
        profile, created = Profile.objects.get_or_create(user=user, defaults={'role': 'STAFF'})
        log_user_action(user, f"Logged in successfully.")
        serializer = UserSerializer(user)
        return Response({
            "message": "Login successful",
            "user": serializer.data
        }, status=status.HTTP_200_OK)
    else:
        return Response({"error": "Invalid username or password"}, status=status.HTTP_400_BAD_REQUEST)

@api_view(['POST'])
def api_logout(request):
    log_user_action(request.user, "Logged out.")
    logout(request)
    return Response({"message": "Logout successful"}, status=status.HTTP_200_OK)

@api_view(['GET'])
def api_user_status(request):
    if request.user.is_authenticated:
        # Ensure profile exists
        profile, created = Profile.objects.get_or_create(user=request.user, defaults={'role': 'STAFF'})
        serializer = UserSerializer(request.user)
        return Response(serializer.data)
    return Response({"error": "Not authenticated"}, status=status.HTTP_401_UNAUTHORIZED)

# ==========================================
# PUBLIC & GENERAL ENDPOINTS
# ==========================================

@api_view(['GET'])
@permission_classes([AllowAny])
def get_departments(request):
    cache_key = f"depts:{get_portal_cache_version()}"
    cached = cache.get(cache_key)
    if cached is not None:
        return _set_public_cache_headers(Response(cached), request)
    departments = Department.objects.prefetch_related(
        Prefetch(
            'faculty',
            queryset=Faculty.objects.filter(Q(is_hod=True) | Q(designation__icontains='hod'), status='APPROVED').order_by('-is_hod', '-id'),
            to_attr='approved_hods'
        )
    ).all()
    data = DepartmentSerializer(departments, many=True).data
    cache.set(cache_key, data, timeout=PORTAL_CACHE_TTL)
    return _set_public_cache_headers(Response(data), request)

@api_view(['GET'])
@permission_classes([AllowAny])
def get_department_detail(request, code):
    academic_year = request.query_params.get('academic_year')
    ver = get_portal_cache_version()
    if not request.user.is_authenticated:
        anon_key = f"dept_detail:{ver}:{code}:0:{academic_year or ''}"
        cached = cache.get(anon_key)
        if cached is not None:
            return _set_public_cache_headers(Response(cached), request)

    department = get_object_or_404(Department, code=code)
    is_authorized = is_staff_for_dept(request.user, department.id) if request.user.is_authenticated else False

    cache_key = f"dept_detail:{ver}:{code}:{int(is_authorized)}:{academic_year or ''}"
    cached = cache.get(cache_key)
    if cached is not None:
        return _set_public_cache_headers(Response(cached), request)

    if connection.vendor == 'postgresql':
        payload = _pg_fetch_department_detail(department.id, is_authorized, academic_year)
        cache.set(cache_key, payload, timeout=PORTAL_CACHE_TTL)
        return _set_public_cache_headers(Response(payload), request)

    serializer = DepartmentSerializer(department)
    
    if is_authorized:
        faculties = Faculty.objects.select_related('department', 'created_by', 'approved_by').filter(department=department).order_by('-is_hod', 'name')
        placements = Placement.objects.select_related('department', 'created_by', 'approved_by').filter(department=department).order_by('-year', 'student_name')
        visits = IndustrialVisit.objects.select_related('department', 'created_by', 'approved_by').filter(department=department).order_by('-date_of_visit')
        alumni_talks = AlumniTalk.objects.select_related('department', 'created_by', 'approved_by').filter(department=department).order_by('-date_of_talk')
        toppers = AcademicTopper.objects.select_related('department', 'created_by', 'approved_by').filter(department=department).order_by('class_year', 'rank')
        mous = MOU.objects.select_related('department', 'created_by', 'approved_by').filter(department=department).order_by('-start_date')
    else:
        faculties = Faculty.objects.select_related('department', 'created_by', 'approved_by').filter(department=department, status='APPROVED').order_by('-is_hod', 'name')
        placements = Placement.objects.select_related('department', 'created_by', 'approved_by').filter(department=department, status='APPROVED').order_by('-year', 'student_name')
        visits = IndustrialVisit.objects.select_related('department', 'created_by', 'approved_by').filter(department=department, status='APPROVED').order_by('-date_of_visit')
        alumni_talks = AlumniTalk.objects.select_related('department', 'created_by', 'approved_by').filter(department=department, status='APPROVED').order_by('-date_of_talk')
        toppers = AcademicTopper.objects.select_related('department', 'created_by', 'approved_by').filter(department=department, status='APPROVED').order_by('class_year', 'rank')
        mous = MOU.objects.select_related('department', 'created_by', 'approved_by').filter(department=department, status='APPROVED').order_by('-start_date')

    if academic_year:
        placements = placements.filter(academic_year=academic_year)
        visits = visits.filter(academic_year=academic_year)
        alumni_talks = alumni_talks.filter(academic_year=academic_year)
        toppers = toppers.filter(academic_year=academic_year)
        mous = mous.filter(academic_year=academic_year)

    notices = Notice.objects.select_related('department').filter(department=department, is_active=True).order_by('-date')
    downloads = Download.objects.select_related('department').filter(department=department)

    payload = {
        "department": serializer.data,
        "faculties": FacultySerializer(faculties, many=True).data,
        "notices": NoticeSerializer(notices, many=True).data,
        "placements": PlacementSerializer(placements, many=True).data,
        "visits": IndustrialVisitSerializer(visits, many=True).data,
        "downloads": DownloadSerializer(downloads, many=True).data,
        "alumni_talks": AlumniTalkSerializer(alumni_talks, many=True).data,
        "toppers": AcademicTopperSerializer(toppers, many=True).data,
        "mous": MOUSerializer(mous, many=True).data,
    }
    cache.set(cache_key, payload, timeout=PORTAL_CACHE_TTL)
    return _set_public_cache_headers(Response(payload), request)

# Submit Contact Message
@api_view(['POST'])
@permission_classes([AllowAny])
def submit_contact(request):
    serializer = ContactMessageSerializer(data=request.data)
    if serializer.is_valid():
        serializer.save()
        return Response({"message": "Message submitted successfully!"}, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)



# ==========================================
# STAFF & ADMIN CRUD ENDPOINTS (Unified)
# ==========================================

# Generic view to add models under a department
@api_view(['POST'])
@parser_classes([MultiPartParser, FormParser])
def add_department_item(request, dept_id, model_type):
    if not is_staff_for_dept(request.user, dept_id):
        return Response({"error": "Unauthorized to edit this department."}, status=status.HTTP_403_FORBIDDEN)
    
    data = request.data.copy()
    data['department'] = int(dept_id)

    # Resolve serializer by model_type
    serializers_map = {
        'faculty': FacultySerializer,
        'faculties': FacultySerializer,
        'visits': IndustrialVisitSerializer,
        'industrial-visits': IndustrialVisitSerializer,
        'industrial_visits': IndustrialVisitSerializer,
        'placements': PlacementSerializer,
        'placement': PlacementSerializer,
        'notices': NoticeSerializer,
        'notice': NoticeSerializer,
        'downloads': DownloadSerializer,
        'download': DownloadSerializer,
        'alumni_talk': AlumniTalkSerializer,
        'alumni_talks': AlumniTalkSerializer,
        'alumni-talks': AlumniTalkSerializer,
        'topper': AcademicTopperSerializer,
        'toppers': AcademicTopperSerializer,
        'academic-toppers': AcademicTopperSerializer,
        'academic_toppers': AcademicTopperSerializer,
        'mou': MOUSerializer,
        'mous': MOUSerializer,
        'expert-lectures': ExpertLectureSerializer,
        'expert_lectures': ExpertLectureSerializer,
        'expert_lecture': ExpertLectureSerializer,
        'cocurricular': CoCurricularActivitySerializer,
        'cocurricular-activities': CoCurricularActivitySerializer,
        'cocurricular_activities': CoCurricularActivitySerializer,
        'extracurricular': ExtracurricularActivitySerializer,
        'extracurricular-activities': ExtracurricularActivitySerializer,
        'extracurricular_activities': ExtracurricularActivitySerializer,
        'department-updates': DepartmentUpdateSerializer,
        'department_updates': DepartmentUpdateSerializer,
        'department-documents': DepartmentDocumentSerializer,
        'department_documents': DepartmentDocumentSerializer,
        'students': StudentSerializer,
        'student': StudentSerializer,
    }

    if model_type not in serializers_map:
        return Response({"error": "Invalid resource type"}, status=status.HTTP_400_BAD_REQUEST)

    serializer_class = serializers_map[model_type]
    serializer = serializer_class(data=data)
    
    if serializer.is_valid():
        obj = serializer.save()
        log_user_action(request.user, f"Added {model_type} item: {str(obj)}")
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

# Update or Delete items
@api_view(['PUT', 'DELETE'])
@parser_classes([MultiPartParser, FormParser])
def manage_department_item(request, model_type, item_id):
    models_map = {
        'faculty': (Faculty, FacultySerializer),
        'faculties': (Faculty, FacultySerializer),
        'visits': (IndustrialVisit, IndustrialVisitSerializer),
        'industrial-visits': (IndustrialVisit, IndustrialVisitSerializer),
        'industrial_visits': (IndustrialVisit, IndustrialVisitSerializer),
        'placements': (Placement, PlacementSerializer),
        'placement': (Placement, PlacementSerializer),
        'notices': (Notice, NoticeSerializer),
        'notice': (Notice, NoticeSerializer),
        'downloads': (Download, DownloadSerializer),
        'download': (Download, DownloadSerializer),
        'alumni_talk': (AlumniTalk, AlumniTalkSerializer),
        'alumni_talks': (AlumniTalk, AlumniTalkSerializer),
        'alumni-talks': (AlumniTalk, AlumniTalkSerializer),
        'topper': (AcademicTopper, AcademicTopperSerializer),
        'toppers': (AcademicTopper, AcademicTopperSerializer),
        'academic-toppers': (AcademicTopper, AcademicTopperSerializer),
        'academic_toppers': (AcademicTopper, AcademicTopperSerializer),
        'mou': (MOU, MOUSerializer),
        'mous': (MOU, MOUSerializer),
        'expert-lectures': (ExpertLecture, ExpertLectureSerializer),
        'expert_lectures': (ExpertLecture, ExpertLectureSerializer),
        'expert_lecture': (ExpertLecture, ExpertLectureSerializer),
        'cocurricular': (CoCurricularActivity, CoCurricularActivitySerializer),
        'cocurricular-activities': (CoCurricularActivity, CoCurricularActivitySerializer),
        'cocurricular_activities': (CoCurricularActivity, CoCurricularActivitySerializer),
        'extracurricular': (ExtracurricularActivity, ExtracurricularActivitySerializer),
        'extracurricular-activities': (ExtracurricularActivity, ExtracurricularActivitySerializer),
        'extracurricular_activities': (ExtracurricularActivity, ExtracurricularActivitySerializer),
        'department-updates': (DepartmentUpdate, DepartmentUpdateSerializer),
        'department_updates': (DepartmentUpdate, DepartmentUpdateSerializer),
        'department-documents': (DepartmentDocument, DepartmentDocumentSerializer),
        'department_documents': (DepartmentDocument, DepartmentDocumentSerializer),
        'students': (Student, StudentSerializer),
        'student': (Student, StudentSerializer),
    }

    if model_type not in models_map or not models_map[model_type]:
        return Response({"error": "Invalid or unsupported resource type"}, status=status.HTTP_400_BAD_REQUEST)

    model_class, serializer_class = models_map[model_type]
    obj = get_object_or_404(model_class, id=item_id)
    
    # Check permission
    dept_id = obj.department.id if getattr(obj, 'department', None) else None
    if dept_id and not is_staff_for_dept(request.user, dept_id):
        return Response({"error": "Unauthorized to edit this department's data."}, status=status.HTTP_403_FORBIDDEN)
    if not dept_id and not is_super_admin(request.user):
        return Response({"error": "Super Admin access required."}, status=status.HTTP_403_FORBIDDEN)

    if request.method == 'DELETE':
        log_user_action(request.user, f"Deleted {model_type} item: {str(obj)}")
        obj.delete()
        return Response({"message": "Deleted successfully"}, status=status.HTTP_200_OK)

    elif request.method == 'PUT':
        data = request.data.copy()
        data['department'] = obj.department.id
        
        

        # Allow partial updates
        serializer = serializer_class(obj, data=data, partial=True)
        if serializer.is_valid():
            updated_obj = serializer.save()
            log_user_action(request.user, f"Updated {model_type} item: {str(updated_obj)}")
            return Response(serializer.data, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

# Update Department overview / Vision / Mission
@api_view(['PUT', 'POST'])
@parser_classes([MultiPartParser, FormParser])
def update_department_details(request, dept_id):
    if not is_staff_for_dept(request.user, dept_id):
        return Response({"error": "Unauthorized."}, status=status.HTTP_403_FORBIDDEN)
    
    dept = get_object_or_404(Department, id=dept_id)
    
    if request.user.profile.role == 'EDITOR':
        from .serializers import DepartmentUpdateSerializer
        serializer = DepartmentUpdateSerializer(data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save(department=dept, created_by=request.user, status='PENDING_HOD')
            log_user_action(request.user, f"Requested department update for {dept.code}")
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    else:
        serializer = DepartmentSerializer(dept, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save()
            log_user_action(request.user, f"Updated department info for {dept.code}")
            return Response(serializer.data, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

# ==========================================
# SUPER ADMIN SPECIFIC APIS
# ==========================================

# Super Admin Approvals


@api_view(['GET'])
@permission_classes([AllowAny])
def get_admin_dashboard_stats(request):
    if not is_super_admin(request.user):
        return Response({"error": "Super Admin access required."}, status=status.HTTP_403_FORBIDDEN)

    cache_key = f"admin_stats:{get_portal_cache_version()}"
    cached = cache.get(cache_key)
    if cached is not None:
        return Response(cached)

    # 1. Single consolidated UNION ALL query for all per-department counts + notice total
    fac_counts, plc_counts, el_counts, iv_counts, co_counts, ex_counts, stu_counts = {}, {}, {}, {}, {}, {}, {}
    total_notices = 0
    with connection.cursor() as cursor:
        cursor.execute("""
            SELECT 'fac' AS kind, department_id, COUNT(*) FROM core_faculty GROUP BY department_id
            UNION ALL
            SELECT 'plc', department_id, COUNT(*) FROM core_placement GROUP BY department_id
            UNION ALL
            SELECT 'el', department_id, COUNT(*) FROM core_expertlecture WHERE status = 'APPROVED' GROUP BY department_id
            UNION ALL
            SELECT 'iv', department_id, COUNT(*) FROM core_industrialvisit WHERE status = 'APPROVED' GROUP BY department_id
            UNION ALL
            SELECT 'co', department_id, COUNT(*) FROM core_cocurricularactivity WHERE status = 'APPROVED' GROUP BY department_id
            UNION ALL
            SELECT 'ex', department_id, COUNT(*) FROM core_extracurricularactivity WHERE status = 'APPROVED' GROUP BY department_id
            UNION ALL
            SELECT 'stu', department_id, COUNT(*) FROM core_student GROUP BY department_id
            UNION ALL
            SELECT 'not', 0, COUNT(*) FROM core_notice
        """)
        buckets = {
            'fac': fac_counts, 'plc': plc_counts, 'el': el_counts,
            'iv': iv_counts, 'co': co_counts, 'ex': ex_counts, 'stu': stu_counts,
        }
        for kind, dept_id, cnt in cursor.fetchall():
            if kind == 'not':
                total_notices = cnt
            elif dept_id is not None and kind in buckets:
                buckets[kind][dept_id] = cnt

    departments = list(Department.objects.all())
    total_depts = len(departments)
    total_fac = sum(fac_counts.values())
    stats = {
        "total_departments": total_depts,
        "departments_count": total_depts,
        "total_faculty": total_fac,
        "total_faculty_count": total_fac,
        "total_notices": total_notices,
        "total_expert_lectures": sum(el_counts.values()),
        "total_industrial_visits": sum(iv_counts.values()),
        "total_cocurricular": sum(co_counts.values()),
        "total_extracurricular": sum(ex_counts.values()),
        "total_placements": sum(plc_counts.values()),
        "total_students": sum(stu_counts.values()),
    }

    # 2. Activity Logs (recent 15)
    logs = ActivityLog.objects.select_related('user').order_by('-timestamp')[:15]
    stats['recent_activities'] = ActivityLogSerializer(logs, many=True).data

    # 3. Department-wise stats for charts
    dept_stats = []
    for dept in departments:
        fac_c = fac_counts.get(dept.id, 0)
        el_c = el_counts.get(dept.id, 0)
        iv_c = iv_counts.get(dept.id, 0)
        co_c = co_counts.get(dept.id, 0)
        ex_c = ex_counts.get(dept.id, 0)
        dept_stats.append({
            "name": dept.name,
            "code": dept.code,
            "faculties_count": fac_c,
            "faculty_count": fac_c,
            "placements_count": plc_counts.get(dept.id, 0),
            "expert_lectures_count": el_c,
            "industrial_visits_count": iv_c,
            "events_count": el_c + iv_c + co_c + ex_c,
            "students_count": stu_counts.get(dept.id, 0)
        })
    stats['department_wise_stats'] = dept_stats

    # 4. Contact messages (recent 10)
    messages = ContactMessage.objects.select_related('department').order_by('-submitted_at')[:10]
    stats['contact_messages'] = ContactMessageSerializer(messages, many=True).data

    cache.set(cache_key, stats, timeout=PORTAL_CACHE_TTL)
    return Response(stats)

# Super Admin Manage Departments
@api_view(['POST', 'PUT', 'DELETE'])
@parser_classes([MultiPartParser, FormParser])
def admin_manage_department(request, dept_id=None):
    if not is_super_admin(request.user):
        return Response({"error": "Super Admin access required."}, status=status.HTTP_403_FORBIDDEN)
        
    if request.method == 'POST':
        serializer = DepartmentSerializer(data=request.data)
        if serializer.is_valid():
            dept = serializer.save()
            log_user_action(request.user, f"Created department: {dept.name} ({dept.code})")
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        print("DEPARTMENT POST ERRORS:", serializer.errors)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        
    dept = get_object_or_404(Department, id=dept_id)
    
    if request.method == 'DELETE':
        log_user_action(request.user, f"Deleted department: {dept.name} ({dept.code})")
        dept.delete()
        return Response({"message": "Department deleted successfully"})
        
    elif request.method == 'PUT':
        serializer = DepartmentSerializer(dept, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save()
            log_user_action(request.user, f"Updated department settings: {dept.code}")
            return Response(serializer.data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

# Super Admin Manage Staff Accounts
@api_view(['GET', 'POST', 'PUT', 'DELETE'])
def admin_manage_staff(request, staff_id=None):
    if not is_super_admin(request.user):
        return Response({"error": "Super Admin access required."}, status=status.HTTP_403_FORBIDDEN)

    if request.method == 'GET':
        cache_key = f"admin_staff:{get_portal_cache_version()}"
        cached = cache.get(cache_key)
        if cached is not None:
            return Response(cached)
        staff_profiles = (
            Profile.objects
            .select_related('user', 'department')
            .exclude(role='SUPER_ADMIN')
            .order_by('department__name', 'role')
        )
        users_data = [
            {
                'id': p.user.id,
                'username': p.user.username,
                'email': p.user.email,
                'role': p.role,
                'department_id': p.department_id,
                'department_code': p.department.code if p.department else None,
            }
            for p in staff_profiles
        ]
        cache.set(cache_key, users_data, timeout=PORTAL_CACHE_TTL)
        return Response(users_data)

    elif request.method == 'POST':
        username = request.data.get('username')
        password = request.data.get('password')
        email = request.data.get('email')
        dept_id = request.data.get('department') # ID of department

        if not username or not password:
            return Response({"error": "Username and password are required."}, status=status.HTTP_400_BAD_REQUEST)

        if User.objects.filter(username=username).exists():
            return Response({"error": "Username already exists."}, status=status.HTTP_400_BAD_REQUEST)

        dept = get_object_or_404(Department, id=dept_id) if dept_id else None
        user = User.objects.create_user(username=username, password=password, email=email)
        # Get role from payload if exists, otherwise default to STAFF
        role = request.data.get('role', 'STAFF')
        Profile.objects.create(user=user, role=role, department=dept)
        
        dept_code_str = dept.code if dept else "General"
        log_user_action(request.user, f"Created staff account '{username}' for {dept_code_str}")
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)

    elif request.method == 'PUT':
        user = get_object_or_404(User, id=staff_id)
        username = request.data.get('username')
        password = request.data.get('password')
        email = request.data.get('email')
        dept_id = request.data.get('department')

        if username:
            user.username = username
        if email:
            user.email = email
        if password:
            user.set_password(password)
        user.save()

        role = request.data.get('role')
        if dept_id is not None or role:
            profile = user.profile
            if dept_id is not None:
                if str(dept_id).strip() == "":
                    profile.department = None
                else:
                    profile.department = get_object_or_404(Department, id=dept_id)
            if role:
                profile.role = role
            profile.save()

        log_user_action(request.user, f"Modified staff account '{user.username}'")
        return Response(UserSerializer(user).data)

    elif request.method == 'DELETE':
        user = get_object_or_404(User, id=staff_id)
        if user.is_superuser:
            return Response({"error": "Cannot delete superuser."}, status=status.HTTP_400_BAD_REQUEST)
        log_user_action(request.user, f"Deleted staff account '{user.username}'")
        user.delete()
        return Response({"message": "Staff user deleted successfully."})

@api_view(['POST'])
def admin_reset_staff_password(request, staff_id):
    if not is_super_admin(request.user):
        return Response({"error": "Super Admin access required."}, status=status.HTTP_403_FORBIDDEN)
        
    user = get_object_or_404(User, id=staff_id)
    if user.is_superuser and user != request.user:
        return Response({"error": "Cannot reset another superuser's password."}, status=status.HTTP_403_FORBIDDEN)
        
    new_password = request.data.get('new_password')
    if not new_password:
        return Response({"error": "New password is required."}, status=status.HTTP_400_BAD_REQUEST)
        
    user.set_password(new_password)
    user.save()
    log_user_action(request.user, f"Reset password for staff account '{user.username}'")
    return Response({"message": "Password reset successfully."})


# Export Data / Mock Backup API
@api_view(['GET'])
def backup_database(request):
    if not is_super_admin(request.user):
        return Response({"error": "Super Admin access required."}, status=status.HTTP_403_FORBIDDEN)
    
    # We will bundle key data in a JSON structure
    backup_data = {
        "departments": DepartmentSerializer(Department.objects.all(), many=True).data,
        "faculty": FacultySerializer(Faculty.objects.select_related('department', 'created_by', 'approved_by').all(), many=True).data,
        "notices": NoticeSerializer(Notice.objects.all(), many=True).data,
        "placements": PlacementSerializer(Placement.objects.select_related('department', 'created_by', 'approved_by').all(), many=True).data,
        "activities": ActivityLogSerializer(ActivityLog.objects.select_related('user').order_by('-timestamp')[:50], many=True).data,
        "backup_date": timezone.now().strftime("%Y-%m-%d %H:%M:%S")
    }
    
    log_user_action(request.user, "Downloaded system database backup.")
    
    response = Response(backup_data)
    response['Content-Disposition'] = 'attachment; filename=dkte_ycp_database_backup.json'
    return response
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser

class BaseApprovalViewSet(viewsets.ModelViewSet):
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    
    def get_permissions(self):
        from rest_framework.permissions import AllowAny, IsAuthenticated
        if self.action in ['list', 'retrieve']:
            permission_classes = [AllowAny]
        else:
            permission_classes = [IsAuthenticated]
        return [permission() for permission in permission_classes]
        
    def get_queryset(self):
        user = self.request.user
        qs = self.queryset
        
        status_param = self.request.query_params.get('status')
        dept_param = self.request.query_params.get('department')
        year_param = self.request.query_params.get('academic_year')
        
        if not user.is_authenticated or not hasattr(user, 'profile'):
            qs = qs.filter(status='APPROVED')
            if dept_param: qs = qs.filter(department_id=dept_param)
            if year_param and hasattr(self.queryset.model, 'academic_year'):
                qs = qs.filter(academic_year=year_param)
            return qs.order_by('-id')
            
        if user.profile.role not in ['MAIN_ADMIN', 'PRINCIPAL', 'OFFICE_DEAN']:
            qs = qs.filter(department=user.profile.department)
            
        if status_param: qs = qs.filter(status=status_param)
        if dept_param: qs = qs.filter(department_id=dept_param)
        if year_param and hasattr(self.queryset.model, 'academic_year'):
            qs = qs.filter(academic_year=year_param)
            
        return qs.order_by('-id')

    def perform_create(self, serializer):
        user_role = getattr(getattr(self.request.user, 'profile', None), 'role', None)
        initial_status = 'APPROVED' if user_role in ['HOD', 'MAIN_ADMIN', 'PRINCIPAL'] else 'PENDING_HOD'
        approved_by_user = self.request.user if initial_status == 'APPROVED' else None
        extra = {}
        if hasattr(self.queryset.model, 'academic_year'):
            ay_raw = serializer.validated_data.get('academic_year')
            ay_norm = _normalize_academic_year(ay_raw) if ay_raw else None
            extra['academic_year'] = ay_norm or _get_current_academic_year()
        serializer.save(
            created_by=self.request.user,
            department=get_target_department(self.request),
            status=initial_status,
            approved_by=approved_by_user,
            **extra,
        )
        bump_portal_cache()

    def perform_update(self, serializer):
        serializer.save()
        bump_portal_cache()

    def perform_destroy(self, instance):
        instance.delete()
        bump_portal_cache()

    @action(detail=False, methods=['post'], parser_classes=[MultiPartParser, FormParser])
    def upload_csv(self, request):
        if request.user.profile.role not in ['EDITOR', 'HOD', 'MAIN_ADMIN', 'PRINCIPAL', 'OFFICE_DEAN']:
            return Response({'error': 'Unauthorized to upload data'}, status=403)
            
        file_obj = request.FILES.get('file')
        if not file_obj or not file_obj.name.endswith('.csv'):
            return Response({'error': 'Please provide a valid CSV file'}, status=400)
            
        import csv
        import io
        from datetime import datetime
        
        date_fields = {'date_of_lecture', 'date_of_visit', 'date', 'date_of_talk', 'start_date', 'end_date'}
        target_dept = get_target_department(request)
        user_role = getattr(getattr(request.user, 'profile', None), 'role', None)
        initial_status = 'APPROVED' if user_role in ['HOD', 'MAIN_ADMIN', 'PRINCIPAL'] else 'PENDING_HOD'
        approved_by_user = request.user if initial_status == 'APPROVED' else None

        try:
            decoded_file = file_obj.read().decode('utf-8-sig', errors='ignore')
            reader = csv.DictReader(io.StringIO(decoded_file))
            req_default_ay = _normalize_academic_year(request.data.get('default_academic_year'))
            has_ay_field = hasattr(self.queryset.model, 'academic_year')

            count = 0
            for row in reader:
                cleaned_row = {k.strip('\ufeff').strip(): (v.strip() if v is not None else '') for k, v in row.items() if k}
                if not any(cleaned_row.values()):
                    continue

                # Case-insensitive column aliases (e.g. "Academic Year", "AY", "Prize")
                lower_map = {k.lower().replace(' ', '_'): v for k, v in cleaned_row.items()}
                if has_ay_field and not cleaned_row.get('academic_year'):
                    for alias in ('academic_year', 'academic_yr', 'ay', 'year'):
                        if lower_map.get(alias):
                            cleaned_row['academic_year'] = lower_map[alias]
                            break
                if 'award_prize' not in cleaned_row and lower_map.get('prize'):
                    cleaned_row['award_prize'] = lower_map['prize']

                parsed_row_date = None
                for df in date_fields:
                    if df in cleaned_row:
                        val = cleaned_row[df]
                        if not val:
                            cleaned_row[df] = None
                        else:
                            for fmt in ('%Y-%m-%d', '%d-%b-%Y', '%d-%m-%Y', '%d/%m/%Y'):
                                try:
                                    dt_obj = datetime.strptime(val, fmt).date()
                                    cleaned_row[df] = dt_obj.isoformat()
                                    if parsed_row_date is None:
                                        parsed_row_date = dt_obj
                                    break
                                except ValueError:
                                    continue

                if has_ay_field:
                    ay_norm = _normalize_academic_year(cleaned_row.get('academic_year'))
                    if not ay_norm and parsed_row_date is not None:
                        ay_norm = _get_current_academic_year(parsed_row_date)
                    cleaned_row['academic_year'] = ay_norm or req_default_ay or _get_current_academic_year()

                cleaned_row['department'] = target_dept.id
                serializer = self.get_serializer(data=cleaned_row)
                if serializer.is_valid():
                    if hasattr(self.queryset.model, 'status'):
                        serializer.save(
                            created_by=request.user,
                            department=target_dept,
                            status=initial_status,
                            approved_by=approved_by_user
                        )
                    else:
                        serializer.save(department=target_dept)
                    count += 1
                else:
                    print("CSV Row Error:", serializer.errors)
                    
            bump_portal_cache()
            return Response({'status': 'success', 'count': count})
        except Exception as e:
            return Response({'error': str(e)}, status=500)

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        if request.user.profile.role != 'HOD': return Response({'error': 'Only HOD can approve'}, status=403)
        obj = self.get_object()
        obj.status = 'APPROVED'
        obj.approved_by = request.user
        obj.save()
        bump_portal_cache()
        return Response({'status': 'Approved'})

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        if request.user.profile.role != 'HOD': return Response({'error': 'Only HOD can reject'}, status=403)
        reason = request.data.get('reason', 'No reason provided')
        obj = self.get_object()
        obj.status = 'REJECTED'
        obj.rejection_reason = reason
        obj.save()
        bump_portal_cache()
        return Response({'status': 'Rejected'})

class FacultyViewSet(BaseApprovalViewSet):
    queryset = Faculty.objects.select_related('department', 'created_by', 'approved_by').all()
    serializer_class = FacultySerializer

class PlacementViewSet(BaseApprovalViewSet):
    queryset = Placement.objects.select_related('department', 'created_by', 'approved_by').all()
    serializer_class = PlacementSerializer





class ExpertLectureViewSet(BaseApprovalViewSet):
    queryset = ExpertLecture.objects.select_related('department', 'created_by', 'approved_by').all()
    serializer_class = ExpertLectureSerializer


class IndustrialVisitViewSet(BaseApprovalViewSet):
    queryset = IndustrialVisit.objects.select_related('department', 'created_by', 'approved_by').all()
    serializer_class = IndustrialVisitSerializer


class CoCurricularActivityViewSet(BaseApprovalViewSet):
    queryset = CoCurricularActivity.objects.select_related('department', 'created_by', 'approved_by').all()
    serializer_class = CoCurricularActivitySerializer

class ExtracurricularActivityViewSet(BaseApprovalViewSet):
    queryset = ExtracurricularActivity.objects.select_related('department', 'created_by', 'approved_by').all()
    serializer_class = ExtracurricularActivitySerializer


class DepartmentDocumentViewSet(BaseApprovalViewSet):
    queryset = DepartmentDocument.objects.select_related('department', 'created_by', 'approved_by').all()
    serializer_class = DepartmentDocumentSerializer

class DepartmentUpdateViewSet(BaseApprovalViewSet):
    queryset = DepartmentUpdate.objects.select_related('department', 'created_by', 'approved_by').all()
    serializer_class = DepartmentUpdateSerializer

import csv
import io

class StudentViewSet(viewsets.ModelViewSet):
    queryset = Student.objects.select_related('department').all()
    serializer_class = StudentSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    
    @action(detail=False, methods=['post'], parser_classes=[MultiPartParser, FormParser])
    def upload_csv(self, request):
        if request.user.profile.role not in ['EDITOR', 'MAIN_ADMIN', 'PRINCIPAL', 'OFFICE_DEAN', 'HOD']:
            return Response({'error': 'Unauthorized to upload data'}, status=403)
            
        file_obj = request.FILES.get('file')
        if not file_obj or not file_obj.name.endswith('.csv'):
            return Response({'error': 'Please provide a valid CSV file'}, status=400)
            
        import csv
        import io
        
        try:
            decoded_file = file_obj.read().decode('utf-8-sig')
            io_string = io.StringIO(decoded_file)
            reader = csv.DictReader(io_string)
            
            created_count = 0
            dept = get_target_department(request)
            class_name_from_form = request.data.get('class_name', '')
            
            for row in reader:
                enroll_no = row.get('Enrollment Number', row.get('enroll_no', row.get('PRN', ''))).strip()
                name = row.get('Name', row.get('name', row.get('Student Name', ''))).strip()
                if not enroll_no or not name: continue
                
                csv_class = row.get('Class', row.get('class_name', '')).strip()
                final_class = class_name_from_form if class_name_from_form else csv_class
                roll_raw = row.get('Roll No', row.get('roll_no', '0')).strip()
                try:
                    roll_val = int(roll_raw) if roll_raw else 0
                except ValueError:
                    roll_val = 0
                
                Student.objects.update_or_create(
                    enroll_no=enroll_no,
                    department=dept,
                    defaults={
                        'name': name,
                        'roll_no': roll_val,
                        'class_name': final_class or 'FY',
                        'address': row.get('Address', row.get('address', '')).strip(),
                        'contact_no': row.get('Phone', row.get('phone', row.get('contact_no', ''))).strip(),
                        'parents_no': row.get('Parents No', row.get('parents_no', '')).strip(),
                    }
                )
                created_count += 1
                
            bump_portal_cache()
            return Response({'status': 'success', 'count': created_count})
        except Exception as e:
            return Response({'error': str(e)}, status=400)

    def get_permissions(self):
        from rest_framework.permissions import AllowAny, IsAuthenticated
        if self.action in ['list', 'retrieve']:
            permission_classes = [AllowAny]
        else:
            permission_classes = [IsAuthenticated]
        return [permission() for permission in permission_classes]
        
    def get_queryset(self):
        user = self.request.user
        qs = Student.objects.select_related('department').all()
        dept_param = self.request.query_params.get('department')
        class_param = self.request.query_params.get('class_name')
        
        if not user.is_authenticated or not hasattr(user, 'profile'):
            if dept_param: qs = qs.filter(department_id=dept_param)
            if class_param: qs = qs.filter(class_name=class_param)
            return qs.order_by('enroll_no')
            
        if user.profile.role not in ['MAIN_ADMIN', 'PRINCIPAL', 'OFFICE_DEAN']:
            qs = qs.filter(department=user.profile.department)
            
        if dept_param: qs = qs.filter(department_id=dept_param)
        if class_param: qs = qs.filter(class_name=class_param)
        return qs.order_by('enroll_no')

    
    def perform_create(self, serializer):
        serializer.save(
            department=get_target_department(self.request)
        )
        bump_portal_cache()

    def perform_update(self, serializer):
        serializer.save()
        bump_portal_cache()

    def perform_destroy(self, instance):
        instance.delete()
        bump_portal_cache()

    @action(detail=False, methods=['post', 'delete'])
    def bulk_delete(self, request):
        if not request.user.is_authenticated or not hasattr(request.user, 'profile'):
            return Response({'error': 'Unauthorized'}, status=401)
        if request.user.profile.role not in ['EDITOR', 'HOD', 'MAIN_ADMIN', 'PRINCIPAL', 'OFFICE_DEAN']:
            return Response({'error': 'Unauthorized to delete roll call records'}, status=403)

        dept = get_target_department(request)
        ids = request.data.get('ids') if isinstance(request.data, dict) else None
        class_name = (request.data.get('class_name') if isinstance(request.data, dict) else None) or request.query_params.get('class_name')

        qs = Student.objects.filter(department=dept)
        if ids and isinstance(ids, list):
            deleted_count, _ = qs.filter(id__in=ids).delete()
            log_user_action(request.user, f"Deleted {deleted_count} selected students from {dept.code}")
            return Response({'status': 'deleted', 'count': deleted_count})

        if class_name:
            if class_name != 'ALL':
                qs = qs.filter(class_name=class_name)
            deleted_count, _ = qs.delete()
            log_user_action(request.user, f"Cleared {deleted_count} students ({class_name}) from {dept.code}")
            return Response({'status': 'deleted', 'count': deleted_count})

        return Response({'error': 'Please provide ids or class_name'}, status=400)

class AlumniTalkViewSet(BaseApprovalViewSet):
    queryset = AlumniTalk.objects.select_related('department', 'created_by', 'approved_by').all()
    serializer_class = AlumniTalkSerializer

class AcademicTopperViewSet(BaseApprovalViewSet):
    queryset = AcademicTopper.objects.select_related('department', 'created_by', 'approved_by').all()
    serializer_class = AcademicTopperSerializer

class MOUViewSet(BaseApprovalViewSet):
    queryset = MOU.objects.select_related('department', 'created_by', 'approved_by').all()
    serializer_class = MOUSerializer

@api_view(['GET'])
def get_global_items(request):
    if not (request.user.is_superuser or (hasattr(request.user, 'profile') and request.user.profile.role == 'OFFICE_DEAN')):
        return Response({"error": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
        
    notices = Notice.objects.select_related('department').filter(department__isnull=True)
    downloads = Download.objects.select_related('department').filter(department__isnull=True)
    messages = ContactMessage.objects.filter(department__isnull=True).order_by('-submitted_at')
    
    return Response({
        "notices": NoticeSerializer(notices, many=True).data,
        "downloads": DownloadSerializer(downloads, many=True).data,
        "contact_messages": ContactMessageSerializer(messages, many=True).data
    })

@api_view(['POST'])
@parser_classes([MultiPartParser, FormParser])
def add_global_item(request, model_type):
    if not (request.user.is_superuser or (hasattr(request.user, 'profile') and request.user.profile.role == 'OFFICE_DEAN')):
        return Response({"error": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
        
    data = request.data.copy()
    data['department'] = None
    
    if model_type == 'notices':
        serializer = NoticeSerializer(data=data)
    elif model_type == 'downloads':
        serializer = DownloadSerializer(data=data)
    else:
        return Response({"error": "Invalid model type"}, status=status.HTTP_400_BAD_REQUEST)
        
    if serializer.is_valid():
        serializer.save()
        bump_portal_cache()
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

@api_view(['PUT', 'DELETE'])
@parser_classes([MultiPartParser, FormParser])
def update_global_item(request, model_type, item_id):
    if not (request.user.is_superuser or (hasattr(request.user, 'profile') and request.user.profile.role == 'OFFICE_DEAN')):
        return Response({"error": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
        
    if model_type == 'notices':
        item = get_object_or_404(Notice, id=item_id, department__isnull=True)
        serializer_class = NoticeSerializer
    elif model_type == 'downloads':
        item = get_object_or_404(Download, id=item_id, department__isnull=True)
        serializer_class = DownloadSerializer
    else:
        return Response({"error": "Invalid model type"}, status=status.HTTP_400_BAD_REQUEST)
        
    if request.method == 'DELETE':
        item.delete()
        bump_portal_cache()
        return Response(status=status.HTTP_204_NO_CONTENT)
        
    data = request.data.copy()
    data['department'] = None
    serializer = serializer_class(item, data=data, partial=True)
    if serializer.is_valid():
        serializer.save()
        bump_portal_cache()
        return Response(serializer.data)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

@api_view(['GET'])
def get_public_global_items(request):
    cache_key = f"global_pub:{get_portal_cache_version()}"
    cached = cache.get(cache_key)
    if cached is not None:
        return _set_public_cache_headers(Response(cached), request)
    notices = Notice.objects.select_related('department').filter(department__isnull=True, is_active=True).order_by('-date')
    downloads = Download.objects.select_related('department').filter(department__isnull=True).order_by('-id')
    payload = {
        "notices": NoticeSerializer(notices, many=True).data,
        "downloads": DownloadSerializer(downloads, many=True).data
    }
    cache.set(cache_key, payload, timeout=PORTAL_CACHE_TTL)
    return _set_public_cache_headers(Response(payload), request)

@api_view(['POST'])
def change_my_password(request):
    if not request.user.is_authenticated:
        return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)
        
    old_password = request.data.get('old_password')
    new_password = request.data.get('new_password')
    
    if not old_password or not new_password:
        return Response({"error": "Both old and new passwords are required."}, status=status.HTTP_400_BAD_REQUEST)
        
    if not request.user.check_password(old_password):
        return Response({"error": "Incorrect current password."}, status=status.HTTP_400_BAD_REQUEST)
        
    request.user.set_password(new_password)
    request.user.save()
    
    # Keep user logged in after password change
    from django.contrib.auth import update_session_auth_hash
    update_session_auth_hash(request, request.user)
    
    log_user_action(request.user, "Changed their own password")
    
    return Response({"message": "Password updated successfully."})


@api_view(['GET'])
@permission_classes([AllowAny])
def get_department_activities(request, code):
    """Return all approved activities for a department in a single fast request."""
    cache_key = f"dept_act:{get_portal_cache_version()}:{code}"
    cached = cache.get(cache_key)
    if cached is not None:
        return _set_public_cache_headers(Response(cached), request)
    department = get_object_or_404(Department, code=code)
    if connection.vendor == 'postgresql':
        payload = _pg_fetch_department_activities(department.id)
        cache.set(cache_key, payload, timeout=PORTAL_CACHE_TTL)
        return _set_public_cache_headers(Response(payload), request)
    el = ExpertLecture.objects.select_related('department', 'created_by').filter(department=department, status='APPROVED').order_by('-id')
    iv = IndustrialVisit.objects.select_related('department', 'created_by').filter(department=department, status='APPROVED').order_by('-id')
    co = CoCurricularActivity.objects.select_related('department', 'created_by').filter(department=department, status='APPROVED').order_by('-id')
    ex = ExtracurricularActivity.objects.select_related('department', 'created_by').filter(department=department, status='APPROVED').order_by('-id')
    at = AlumniTalk.objects.select_related('department', 'created_by', 'approved_by').filter(department=department, status='APPROVED').order_by('-id')
    payload = {
        "expert_lectures": ExpertLectureSerializer(el, many=True).data,
        "industrial_visits": IndustrialVisitSerializer(iv, many=True).data,
        "cocurricular": CoCurricularActivitySerializer(co, many=True).data,
        "extracurricular": ExtracurricularActivitySerializer(ex, many=True).data,
        "alumni_talks": AlumniTalkSerializer(at, many=True).data,
    }
    cache.set(cache_key, payload, timeout=PORTAL_CACHE_TTL)
    return _set_public_cache_headers(Response(payload), request)


@api_view(['GET'])
def get_staff_submissions(request):
    """Return all department submission items across all categories in a single request."""
    if not request.user.is_authenticated or not hasattr(request.user, 'profile'):
        return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

    dept_id = request.query_params.get('department')
    status_param = request.query_params.get('status')

    if request.user.profile.role not in ['MAIN_ADMIN', 'PRINCIPAL', 'OFFICE_DEAN']:
        dept_id = request.user.profile.department_id
    elif not dept_id:
        dept_id = request.user.profile.department_id

    if not dept_id:
        return Response([])

    cache_key = f"submissions:{get_portal_cache_version()}:{dept_id}:{status_param or 'ALL'}"
    cached = cache.get(cache_key)
    if cached is not None:
        return Response(cached)

    sources = [
        ('expert-lectures', 'Expert Lecture', ExpertLecture, ExpertLectureSerializer),
        ('alumni-talks', 'Alumni Talk', AlumniTalk, AlumniTalkSerializer),
        ('academic-toppers', 'Academic Topper', AcademicTopper, AcademicTopperSerializer),
        ('mous', 'MOU / Partnership', MOU, MOUSerializer),
        ('industrial-visits', 'Industrial Visit', IndustrialVisit, IndustrialVisitSerializer),
        ('cocurricular', 'Co-Curricular', CoCurricularActivity, CoCurricularActivitySerializer),
        ('extracurricular', 'Extra-Curricular', ExtracurricularActivity, ExtracurricularActivitySerializer),
        ('department-updates', 'Department Update', DepartmentUpdate, DepartmentUpdateSerializer),
        ('faculties', 'Faculty Member', Faculty, FacultySerializer),
        ('placements', 'Placement', Placement, PlacementSerializer),
    ]

    results = []
    for ep_type, label, model_cls, ser_cls in sources:
        qs = model_cls.objects.select_related('department', 'created_by', 'approved_by').filter(department_id=dept_id)
        if status_param:
            qs = qs.filter(status=status_param)
        qs = qs.order_by('-id')
        for item in ser_cls(qs, many=True).data:
            item['_modelType'] = ep_type
            item['_label'] = label
            results.append(item)

    results.sort(key=lambda x: (x.get('created_at') or '', x.get('id') or 0), reverse=True)
    cache.set(cache_key, results, timeout=PORTAL_CACHE_TTL)
    return Response(results)


def serve_media(request, path):
    """Serve media from local MEDIA_ROOT if present, else from PostgreSQL UploadedMedia."""
    import os
    from django.conf import settings
    from django.http import Http404, HttpResponse
    from django.utils._os import safe_join
    from django.views.static import serve
    from core.models import UploadedMedia

    norm_path = str(path).replace('\\', '/').lstrip('/')
    try:
        full_path = safe_join(str(settings.MEDIA_ROOT), norm_path)
        if os.path.isfile(full_path):
            return serve(request, norm_path, document_root=settings.MEDIA_ROOT)
    except Exception:
        pass

    obj = UploadedMedia.objects.filter(name=norm_path).first()
    if obj:
        resp = HttpResponse(bytes(obj.content), content_type=obj.content_type or 'application/octet-stream')
        resp['Cache-Control'] = 'public, max-age=86400'
        return resp

    raise Http404("Media file not found")
