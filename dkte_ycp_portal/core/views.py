from django.shortcuts import get_object_or_404
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.db.models import Count, Q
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
    Department, Profile, Faculty, Laboratory, Notice, Download, Event, 
    Workshop, Seminar, IndustrialVisit, Placement, GalleryImage, Newsletter, 
    StudentAchievement, FacultyAchievement, ActivityLog, ContactMessage, ExpertLecture, CoCurricularActivity, ExtracurricularActivity, Student, DepartmentDocument, DepartmentUpdate
)
from core.serializers import (
    UserSerializer, DepartmentSerializer, FacultySerializer, LaboratorySerializer, 
    NoticeSerializer, DownloadSerializer, EventSerializer, WorkshopSerializer, 
    SeminarSerializer, IndustrialVisitSerializer, PlacementSerializer, 
    GalleryImageSerializer, NewsletterSerializer, StudentAchievementSerializer, 
    FacultyAchievementSerializer, ActivityLogSerializer, ContactMessageSerializer, ExpertLectureSerializer, CoCurricularActivitySerializer, ExtracurricularActivitySerializer, StudentSerializer, DepartmentDocumentSerializer, DepartmentUpdateSerializer
)

# Helper function to log activities
def log_user_action(user, action):
    if user.is_authenticated:
        ActivityLog.objects.create(user=user, action=action)

# Helper function to check role permissions
def is_super_admin(user):
    print("DEBUG is_super_admin:", user, user.is_authenticated, getattr(user, 'profile', None), getattr(getattr(user, 'profile', None), 'role', None))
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
    departments = Department.objects.all()
    serializer = DepartmentSerializer(departments, many=True)
    return Response(serializer.data)

@api_view(['GET'])
@permission_classes([AllowAny])
def get_department_detail(request, code):
    department = get_object_or_404(Department, code=code)
    serializer = DepartmentSerializer(department)
    
    # Collect related items
    # If the user is an Editor/HOD of this department, show all (including pending). Otherwise, show only APPROVED.
    is_authorized = is_staff_for_dept(request.user, department.id) if request.user.is_authenticated else False
    
    if is_authorized:
        faculties = Faculty.objects.filter(department=department).order_by('-is_hod', 'name')
        placements = Placement.objects.filter(department=department).order_by('-year', 'student_name')
        events = Event.objects.filter(department=department).order_by('-date')
        visits = IndustrialVisit.objects.filter(department=department).order_by('-date_of_visit')
    else:
        faculties = Faculty.objects.filter(department=department, status='APPROVED').order_by('-is_hod', 'name')
        placements = Placement.objects.filter(department=department, status='APPROVED').order_by('-year', 'student_name')
        events = Event.objects.filter(department=department).order_by('-date')
        visits = IndustrialVisit.objects.filter(department=department, status='APPROVED').order_by('-date_of_visit')

    labs = Laboratory.objects.filter(department=department)
    notices = Notice.objects.filter(department=department, is_active=True).order_by('-date')
    gallery = GalleryImage.objects.filter(department=department)
    downloads = Download.objects.filter(department=department)
    newsletters = Newsletter.objects.filter(department=department, status='APPROVED').order_by('-publish_date')
    workshops = Workshop.objects.filter(department=department).order_by('-date')
    seminars = Seminar.objects.filter(department=department).order_by('-date')
    student_achievements = StudentAchievement.objects.filter(department=department)
    faculty_achievements = FacultyAchievement.objects.filter(department=department)

    return Response({
        "department": serializer.data,
        "faculties": FacultySerializer(faculties, many=True).data,
        "labs": LaboratorySerializer(labs, many=True).data,
        "events": EventSerializer(events, many=True).data,
        "notices": NoticeSerializer(notices, many=True).data,
        "placements": PlacementSerializer(placements, many=True).data,
        "visits": IndustrialVisitSerializer(visits, many=True).data,
        "gallery": GalleryImageSerializer(gallery, many=True).data,
        "downloads": DownloadSerializer(downloads, many=True).data,
        "newsletters": NewsletterSerializer(newsletters, many=True).data,
        "workshops": WorkshopSerializer(workshops, many=True).data,
        "seminars": SeminarSerializer(seminars, many=True).data,
        "student_achievements": StudentAchievementSerializer(student_achievements, many=True).data,
        "faculty_achievements": FacultyAchievementSerializer(faculty_achievements, many=True).data,
    })

# Submit Contact Message
@api_view(['POST'])
@permission_classes([AllowAny])
def submit_contact(request):
    serializer = ContactMessageSerializer(data=request.data)
    if serializer.is_valid():
        serializer.save()
        return Response({"message": "Message submitted successfully!"}, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

# Public Newsletter search / list
@api_view(['GET'])
@permission_classes([AllowAny])
def public_newsletters(request):
    query = request.query_params.get('search', '')
    newsletters = Newsletter.objects.filter(status='APPROVED').order_by('-publish_date')
    if query:
        newsletters = newsletters.filter(
            Q(title__icontains=query) | 
            Q(description__icontains=query) | 
            Q(department__name__icontains=query)
        )
    serializer = NewsletterSerializer(newsletters, many=True)
    return Response(serializer.data)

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
        'labs': LaboratorySerializer,
        'events': EventSerializer,
        'workshops': WorkshopSerializer,
        'seminars': SeminarSerializer,
        'visits': IndustrialVisitSerializer,
        'placements': PlacementSerializer,
        'gallery': GalleryImageSerializer,
        'notices': NoticeSerializer,
        'downloads': DownloadSerializer,
        'student_achievements': StudentAchievementSerializer,
        'faculty_achievements': FacultyAchievementSerializer,
        'newsletters': NewsletterSerializer,
    }

    if model_type not in serializers_map:
        return Response({"error": "Invalid resource type"}, status=status.HTTP_400_BAD_REQUEST)

    # Force pending status for newsletters created by staff
    if model_type == 'newsletters' and not is_super_admin(request.user):
        data['status'] = 'PENDING'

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
        'labs': (Laboratory, LaboratorySerializer),
        'events': (Event, EventSerializer),
        'workshops': (Workshop, WorkshopSerializer),
        'seminars': (Seminar, SeminarSerializer),
        'visits': (IndustrialVisit, IndustrialVisitSerializer),
        'placements': (Placement, PlacementSerializer),
        'gallery': (GalleryImage, GalleryImageSerializer),
        'notices': (Notice, NoticeSerializer),
        'downloads': (Download, DownloadSerializer),
        'student_achievements': (StudentAchievement, StudentAchievementSerializer),
        'faculty_achievements': (FacultyAchievement, FacultyAchievementSerializer),
        'newsletters': (Newsletter, NewsletterSerializer),
    }

    if model_type not in models_map:
        return Response({"error": "Invalid resource type"}, status=status.HTTP_400_BAD_REQUEST)

    model_class, serializer_class = models_map[model_type]
    obj = get_object_or_404(model_class, id=item_id)
    
    # Check permission
    if not is_staff_for_dept(request.user, obj.department.id):
        return Response({"error": "Unauthorized to edit this department's data."}, status=status.HTTP_430_FORBIDDEN or status.HTTP_403_FORBIDDEN)

    if request.method == 'DELETE':
        log_user_action(request.user, f"Deleted {model_type} item: {str(obj)}")
        obj.delete()
        return Response({"message": "Deleted successfully"}, status=status.HTTP_200_OK)

    elif request.method == 'PUT':
        data = request.data.copy()
        data['department'] = obj.department.id
        
        # Newsletters edited by staff go back to pending unless edited by super admin
        if model_type == 'newsletters' and not is_super_admin(request.user):
            data['status'] = 'PENDING'

        # Allow partial updates
        serializer = serializer_class(obj, data=data, partial=True)
        if serializer.is_valid():
            updated_obj = serializer.save()
            log_user_action(request.user, f"Updated {model_type} item: {str(updated_obj)}")
            return Response(serializer.data, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

# Update Department overview / Vision / Mission
@api_view(['PUT'])
@parser_classes([MultiPartParser, FormParser])
def update_department_details(request, dept_id):
    if not is_staff_for_dept(request.user, dept_id):
        return Response({"error": "Unauthorized."}, status=status.HTTP_403_FORBIDDEN)
    
    dept = get_object_or_404(Department, id=dept_id)
    serializer = DepartmentSerializer(dept, data=request.data, partial=True)
    if serializer.is_valid():
        serializer.save()
        log_user_action(request.user, f"Updated department info for {dept.code}")
        return Response(serializer.data, status=status.HTTP_200_OK)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

# ==========================================
# SUPER ADMIN SPECIFIC APIS
# ==========================================

# Super Admin Newsletter Approvals
@api_view(['GET'])
def get_pending_newsletters(request):
    if not is_super_admin(request.user):
        return Response({"error": "Super Admin access required."}, status=status.HTTP_403_FORBIDDEN)
    
    newsletters = Newsletter.objects.filter(status='PENDING').order_by('-publish_date')
    serializer = NewsletterSerializer(newsletters, many=True)
    return Response(serializer.data)

@api_view(['POST'])
def review_newsletter(request, nl_id):
    if not is_super_admin(request.user):
        return Response({"error": "Super Admin access required."}, status=status.HTTP_403_FORBIDDEN)
    
    newsletter = get_object_or_404(Newsletter, id=nl_id)
    review_action = request.data.get('action') # 'APPROVE' or 'REJECT'
    
    if review_action == 'APPROVE':
        newsletter.status = 'APPROVED'
        newsletter.publish_date = timezone.now().date()
        newsletter.save()
        log_user_action(request.user, f"Approved newsletter: {newsletter.title}")
        return Response({"message": "Newsletter approved and published!"})
    elif review_action == 'REJECT':
        newsletter.status = 'REJECTED'
        newsletter.save()
        log_user_action(request.user, f"Rejected newsletter: {newsletter.title}")
        return Response({"message": "Newsletter rejected."})
    else:
        return Response({"error": "Invalid action. Use 'APPROVE' or 'REJECT'"}, status=status.HTTP_400_BAD_REQUEST)

# Super Admin Dashboard / Analytics API
@api_view(['GET'])
@permission_classes([AllowAny])
def get_admin_dashboard_stats(request):
    if not is_super_admin(request.user):
        return Response({"error": "Super Admin access required."}, status=status.HTTP_403_FORBIDDEN)
    
    # 1. Broad counts
    stats = {
        "total_departments": Department.objects.count(),
        "total_faculty": Faculty.objects.count(),
        "total_newsletters": Newsletter.objects.count(),
        "total_published_newsletters": Newsletter.objects.filter(status='APPROVED').count(),
        "total_pending_newsletters": Newsletter.objects.filter(status='PENDING').count(),
        "total_events": Event.objects.count(),
        "total_notices": Notice.objects.count(),
        "total_expert_lectures": ExpertLecture.objects.filter(status='APPROVED').count(),
        "total_industrial_visits": IndustrialVisit.objects.filter(status='APPROVED').count(),
        "total_cocurricular": CoCurricularActivity.objects.filter(status='APPROVED').count() if hasattr(CoCurricularActivity, 'status') else CoCurricularActivity.objects.count(),
        "total_extracurricular": ExtracurricularActivity.objects.filter(status='APPROVED').count() if hasattr(ExtracurricularActivity, 'status') else ExtracurricularActivity.objects.count(),
        "total_placements": Placement.objects.count(),
        "total_students": Student.objects.count()
    }
    
    # 2. Activity Logs (recent 15)
    logs = ActivityLog.objects.order_by('-timestamp')[:15]
    stats['recent_activities'] = ActivityLogSerializer(logs, many=True).data

    # 3. Department-wise stats for charts
    departments = Department.objects.all()
    dept_stats = []
    for dept in departments:
        dept_stats.append({
            "name": dept.name,
            "code": dept.code,
            "faculties_count": Faculty.objects.filter(department=dept).count(),
            "newsletters_count": Newsletter.objects.filter(department=dept, status='APPROVED').count(),
            "events_count": Event.objects.filter(department=dept).count(),
            "placements_count": Placement.objects.filter(department=dept).count(),
            "expert_lectures_count": ExpertLecture.objects.filter(department=dept, status='APPROVED').count(),
            "industrial_visits_count": IndustrialVisit.objects.filter(department=dept, status='APPROVED').count(),
            "students_count": Student.objects.filter(department=dept).count()
        })
    stats['department_wise_stats'] = dept_stats

    # 4. Contact messages (recent 10)
    messages = ContactMessage.objects.order_by('-submitted_at')[:10]
    stats['contact_messages'] = ContactMessageSerializer(messages, many=True).data
    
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
        staff_profiles = Profile.objects.exclude(role='SUPER_ADMIN').order_by('department__name', 'role')
        users_data = []
        for profile in staff_profiles:
            users_data.append(UserSerializer(profile.user).data)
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

        if dept_id is not None:
            profile = user.profile
            if str(dept_id).strip() == "":
                profile.department = None
            else:
                profile.department = get_object_or_404(Department, id=dept_id)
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
        "faculty": FacultySerializer(Faculty.objects.all(), many=True).data,
        "newsletters": NewsletterSerializer(Newsletter.objects.all(), many=True).data,
        "events": EventSerializer(Event.objects.all(), many=True).data,
        "notices": NoticeSerializer(Notice.objects.all(), many=True).data,
        "placements": PlacementSerializer(Placement.objects.all(), many=True).data,
        "activities": ActivityLogSerializer(ActivityLog.objects.order_by('-timestamp')[:50], many=True).data,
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
        
        if not user.is_authenticated or not hasattr(user, 'profile'):
            qs = qs.filter(status='APPROVED')
            if dept_param: qs = qs.filter(department_id=dept_param)
            return qs.order_by('-id')
            
        if user.profile.role not in ['MAIN_ADMIN', 'PRINCIPAL', 'OFFICE_DEAN']:
            qs = qs.filter(department=user.profile.department)
            
        if status_param: qs = qs.filter(status=status_param)
        if dept_param: qs = qs.filter(department_id=dept_param)
            
        return qs.order_by('-id')

    def perform_create(self, serializer):
        serializer.save(
            created_by=self.request.user,
            department=get_target_department(self.request),
            status='PENDING_HOD'
        )

    @action(detail=False, methods=['post'], parser_classes=[MultiPartParser, FormParser])
    def upload_csv(self, request):
        if request.user.profile.role != 'EDITOR':
            return Response({'error': 'Only EDITOR can upload data'}, status=403)
            
        file_obj = request.FILES.get('file')
        if not file_obj or not file_obj.name.endswith('.csv'):
            return Response({'error': 'Please provide a valid CSV file'}, status=400)
            
        import csv
        import io
        
        try:
            decoded_file = file_obj.read().decode('utf-8-sig', errors='ignore')
            reader = csv.DictReader(io.StringIO(decoded_file))
            
            count = 0
            for row in reader:
                cleaned_row = {k.strip('﻿').strip(): v.strip() for k, v in row.items() if k}
                cleaned_row['department'] = get_target_department(request).id
                
                if not any(cleaned_row.values()):
                    continue
                    
                serializer = self.get_serializer(data=cleaned_row)
                if serializer.is_valid():
                    if hasattr(self.queryset.model, 'status'):
                        serializer.save(
                            created_by=request.user,
                            department=get_target_department(request),
                            status='PENDING_HOD'
                        )
                    else:
                        serializer.save(department=get_target_department(request))
                    count += 1
                else:
                    print("CSV Row Error:", serializer.errors)
                    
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
        return Response({'status': 'Approved'})

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        if request.user.profile.role != 'HOD': return Response({'error': 'Only HOD can reject'}, status=403)
        reason = request.data.get('reason', 'No reason provided')
        obj = self.get_object()
        obj.status = 'REJECTED'
        obj.rejection_reason = reason
        obj.save()
        return Response({'status': 'Rejected'})

class FacultyViewSet(BaseApprovalViewSet):
    queryset = Faculty.objects.all()
    serializer_class = FacultySerializer

class PlacementViewSet(BaseApprovalViewSet):
    queryset = Placement.objects.all()
    serializer_class = PlacementSerializer





class ExpertLectureViewSet(BaseApprovalViewSet):
    queryset = ExpertLecture.objects.all()
    serializer_class = ExpertLectureSerializer

    @action(detail=False, methods=['post'], parser_classes=[MultiPartParser, FormParser])
    def upload_csv(self, request):
        if request.user.profile.role not in ['EDITOR', 'MAIN_ADMIN', 'PRINCIPAL', 'OFFICE_DEAN', 'HOD']:
            return Response({'error': 'Unauthorized to upload data'}, status=403)
            
        file_obj = request.FILES.get('file')
        if not file_obj or not file_obj.name.endswith('.csv'):
            return Response({'error': 'Please provide a valid CSV file'}, status=400)
            
        import csv
        import io
        from datetime import datetime
        
        try:
            decoded_file = file_obj.read().decode('utf-8-sig')
            io_string = io.StringIO(decoded_file)
            reader = csv.reader(io_string)
            next(reader, None) # skip header
            
            count = 0
            for row in reader:
                if len(row) < 5: continue
                
                # Parse date if possible
                date_str = row[2].strip()
                date_obj = None
                if date_str:
                    try:
                        date_obj = datetime.strptime(date_str, '%d-%b-%Y').date()
                    except ValueError:
                        try:
                            date_obj = datetime.strptime(date_str, '%Y-%m-%d').date()
                        except ValueError:
                            pass
                
                beneficiaries = 0
                try:
                    beneficiaries = int(row[3].strip())
                except ValueError:
                    pass

                ExpertLecture.objects.create(
                    department=get_target_department(request),
                    created_by=request.user,
                    status='PENDING_HOD',
                    topic=row[0].strip() if len(row) > 0 else 'Unknown',
                    name_of_expert=row[1].strip() if len(row) > 1 else 'Unknown',
                    date_of_lecture=date_obj or datetime.now().date(),
                    number_of_students_attended=beneficiaries,
                    relevance_po_pso=row[4].strip() if len(row) > 4 else '',
                    year_semester='Unknown',
                    name_of_coordinator='Unknown'
                )
                count += 1
            return Response({'status': 'success', 'count': count})
        except Exception as e:
            return Response({'error': str(e)}, status=400)


class IndustrialVisitViewSet(BaseApprovalViewSet):
    queryset = IndustrialVisit.objects.all()
    serializer_class = IndustrialVisitSerializer

    @action(detail=False, methods=['post'], parser_classes=[MultiPartParser, FormParser])
    def upload_csv(self, request):
        if request.user.profile.role not in ['EDITOR', 'MAIN_ADMIN', 'PRINCIPAL', 'OFFICE_DEAN', 'HOD']:
            return Response({'error': 'Unauthorized to upload data'}, status=403)
            
        file_obj = request.FILES.get('file')
        if not file_obj or not file_obj.name.endswith('.csv'):
            return Response({'error': 'Please provide a valid CSV file'}, status=400)
            
        import csv
        import io
        from datetime import datetime
        
        try:
            decoded_file = file_obj.read().decode('utf-8-sig')
            io_string = io.StringIO(decoded_file)
            reader = csv.reader(io_string)
            next(reader, None) # skip header
            
            count = 0
            for row in reader:
                if len(row) < 7: continue
                
                # Parse date if possible
                date_str = row[1].strip()
                date_obj = None
                if date_str:
                    try:
                        date_obj = datetime.strptime(date_str, '%d-%b-%Y').date()
                    except ValueError:
                        try:
                            date_obj = datetime.strptime(date_str, '%Y-%m-%d').date()
                        except ValueError:
                            pass

                beneficiaries = 0
                try:
                    beneficiaries = int(row[5].strip())
                except ValueError:
                    pass

                IndustrialVisit.objects.create(
                    department=get_target_department(request),
                    created_by=request.user,
                    status='PENDING_HOD',
                    date_of_visit=date_obj or datetime.now().date(),
                    year_semester=row[2].strip() if len(row) > 2 else '',
                    name_of_industry=row[3].strip() if len(row) > 3 else 'Unknown',
                    name_of_coordinator=row[4].strip() if len(row) > 4 else '',
                    no_of_beneficiary=beneficiaries,
                    relevant_to_course=row[6].strip() if len(row) > 6 else '',
                    mapping_po_pso=row[7].strip() if len(row) > 7 else ''
                )
                count += 1
            return Response({'status': 'success', 'count': count})
        except Exception as e:
            return Response({'error': str(e)}, status=400)


class CoCurricularActivityViewSet(BaseApprovalViewSet):
    queryset = CoCurricularActivity.objects.all()
    serializer_class = CoCurricularActivitySerializer

class ExtracurricularActivityViewSet(BaseApprovalViewSet):
    queryset = ExtracurricularActivity.objects.all()
    serializer_class = ExtracurricularActivitySerializer

    @action(detail=False, methods=['post'], parser_classes=[MultiPartParser, FormParser])
    def upload_csv(self, request):
        if request.user.profile.role not in ['EDITOR', 'MAIN_ADMIN', 'PRINCIPAL', 'OFFICE_DEAN', 'HOD']:
            return Response({'error': 'Unauthorized to upload data'}, status=403)
            
        file_obj = request.FILES.get('file')
        if not file_obj or not file_obj.name.endswith('.csv'):
            return Response({'error': 'Please provide a valid CSV file'}, status=400)
            
        import csv
        import io
        from datetime import datetime
        
        try:
            decoded_file = file_obj.read().decode('utf-8-sig')
            io_string = io.StringIO(decoded_file)
            reader = csv.reader(io_string)
            next(reader, None) # skip header
            
            count = 0
            for row in reader:
                if len(row) < 6: continue
                
                # Parse date if possible
                date_str = row[1].strip()
                date_obj = None
                if date_str:
                    try:
                        date_obj = datetime.strptime(date_str, '%d-%b-%Y').date()
                    except ValueError:
                        try:
                            date_obj = datetime.strptime(date_str, '%Y-%m-%d').date()
                        except ValueError:
                            pass

                ExtracurricularActivity.objects.create(
                    department=get_target_department(request),
                    created_by=request.user,
                    status='PENDING_HOD',
                    date=date_obj or datetime.now().date(),
                    type_of_activity=row[2].strip() if len(row) > 2 else 'Unknown',
                    organizing_body=row[3].strip() if len(row) > 3 else '',
                    name_and_enrollno=row[4].strip() if len(row) > 4 else '',
                    award_prize=row[5].strip() if len(row) > 5 else '',
                    relevance_po_pso=row[6].strip() if len(row) > 6 else ''
                )
                count += 1
            return Response({'status': 'success', 'count': count})
        except Exception as e:
            return Response({'error': str(e)}, status=400)


class DepartmentDocumentViewSet(BaseApprovalViewSet):
    queryset = DepartmentDocument.objects.all()
    serializer_class = DepartmentDocumentSerializer

class DepartmentUpdateViewSet(BaseApprovalViewSet):
    queryset = DepartmentUpdate.objects.all()
    serializer_class = DepartmentUpdateSerializer

import csv
import io

class StudentViewSet(viewsets.ModelViewSet):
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
                enroll_no = row.get('Enrollment Number', row.get('enroll_no', row.get('PRN', '')))
                name = row.get('Name', row.get('name', row.get('Student Name', '')))
                if not enroll_no or not name: continue
                
                csv_class = row.get('Class', row.get('class_name', ''))
                final_class = class_name_from_form if class_name_from_form else csv_class
                
                Student.objects.update_or_create(
                    enroll_no=enroll_no,
                    defaults={
                        'department': dept,
                        'name': name,
                        'class_name': final_class,
                        'contact_no': row.get('Phone', row.get('phone', '')),
                    }
                )
                created_count += 1
                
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
        qs = Student.objects.all()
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


@api_view(['GET'])
def get_global_items(request):
    if not (request.user.is_superuser or (hasattr(request.user, 'profile') and request.user.profile.role == 'OFFICE_DEAN')):
        return Response({"error": "Unauthorized"}, status=status.HTTP_403_FORBIDDEN)
        
    notices = Notice.objects.filter(department__isnull=True)
    downloads = Download.objects.filter(department__isnull=True)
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
        return Response(status=status.HTTP_204_NO_CONTENT)
        
    data = request.data.copy()
    data['department'] = None
    serializer = serializer_class(item, data=data, partial=True)
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

@api_view(['GET'])
def get_public_global_items(request):
    notices = Notice.objects.filter(department__isnull=True, is_active=True).order_by('-date')
    downloads = Download.objects.filter(department__isnull=True).order_by('-id')
    return Response({
        "notices": NoticeSerializer(notices, many=True).data,
        "downloads": DownloadSerializer(downloads, many=True).data
    })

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
