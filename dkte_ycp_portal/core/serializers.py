from rest_framework import serializers
from django.contrib.auth.models import User
from core.models import (
    DepartmentUpdate, DepartmentDocument, Student, CoCurricularActivity,
    ExtracurricularActivity, Department, Profile, Faculty, Notice, Download,
    IndustrialVisit, Placement, ActivityLog, ContactMessage,
    AlumniTalk, AcademicTopper, MOU
)

class UserSerializer(serializers.ModelSerializer):
    role = serializers.CharField(source='profile.role', read_only=True)
    department_id = serializers.IntegerField(source='profile.department.id', read_only=True, allow_null=True)
    department_code = serializers.CharField(source='profile.department.code', read_only=True, allow_null=True)

    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'role', 'department_id', 'department_code']

class DepartmentSerializer(serializers.ModelSerializer):
    hod_name = serializers.SerializerMethodField()

    class Meta:
        model = Department
        fields = '__all__'

    def get_hod_name(self, obj):
        hods = getattr(obj, 'approved_hods', None)
        if hods is not None:
            return hods[0].name if hods else None
        hod = obj.faculty.filter(is_hod=True, status='APPROVED').order_by('-id').first()
        if hod:
            return hod.name
        fallback = obj.faculty.filter(designation__icontains='hod', status='APPROVED').order_by('-id').first()
        return fallback.name if fallback else None

class ProfileSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)
    class Meta:
        model = Profile
        fields = ['id', 'user', 'role', 'department']

class FacultySerializer(serializers.ModelSerializer):
    department_code = serializers.CharField(source='department.code', read_only=True)
    created_by_name = serializers.CharField(source='created_by.username', read_only=True)
    approved_by_name = serializers.CharField(source='approved_by.username', read_only=True)

    class Meta:
        model = Faculty
        fields = '__all__'
        read_only_fields = ['department', 'created_by', 'approved_by', 'status']


class IndustrialVisitSerializer(serializers.ModelSerializer):
    class Meta:
        model = IndustrialVisit
        fields = '__all__'
        read_only_fields = ['department', 'created_by', 'approved_by', 'status']

class PlacementSerializer(serializers.ModelSerializer):
    department_code = serializers.CharField(source='department.code', read_only=True)
    created_by_name = serializers.CharField(source='created_by.username', read_only=True)
    approved_by_name = serializers.CharField(source='approved_by.username', read_only=True)

    class Meta:
        model = Placement
        fields = '__all__'
        read_only_fields = ['department', 'created_by', 'approved_by', 'status']


class NoticeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notice
        fields = '__all__'

class DownloadSerializer(serializers.ModelSerializer):
    category_display = serializers.CharField(source='get_category_display', read_only=True)
    
    class Meta:
        model = Download
        fields = '__all__'

class ContactMessageSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True, allow_null=True)
    
    class Meta:
        model = ContactMessage
        fields = '__all__'

class ActivityLogSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='user.username', read_only=True)
    
    class Meta:
        model = ActivityLog
        fields = '__all__'

from .models import ExpertLecture

class ExpertLectureSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True)
    created_by_name = serializers.CharField(source='created_by.username', read_only=True)

    class Meta:
        model = ExpertLecture
        fields = '__all__'
        read_only_fields = ('status', 'rejection_reason', 'created_by', 'approved_by', 'department')

class CoCurricularActivitySerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True)
    created_by_name = serializers.CharField(source='created_by.username', read_only=True)

    class Meta:
        model = CoCurricularActivity
        fields = '__all__'
        read_only_fields = ['department', 'created_by', 'approved_by', 'status']

class ExtracurricularActivitySerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True)
    created_by_name = serializers.CharField(source='created_by.username', read_only=True)

    class Meta:
        model = ExtracurricularActivity
        fields = '__all__'
        read_only_fields = ['department', 'created_by', 'approved_by', 'status']


class StudentSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True)
    class Meta:
        model = Student
        fields = '__all__'
        read_only_fields = ['department']


class DepartmentDocumentSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True)
    created_by_name = serializers.CharField(source='created_by.username', read_only=True)
    approved_by_name = serializers.CharField(source='approved_by.username', read_only=True)
    doc_type_display = serializers.CharField(source='get_doc_type_display', read_only=True)
    
    class Meta:
        model = DepartmentDocument
        fields = '__all__'
        read_only_fields = ['department', 'created_by', 'approved_by', 'status']


class DepartmentUpdateSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True)
    created_by_name = serializers.CharField(source='created_by.username', read_only=True)
    approved_by_name = serializers.CharField(source='approved_by.username', read_only=True)
    
    class Meta:
        model = DepartmentUpdate
        fields = '__all__'
        read_only_fields = ['department', 'created_by', 'approved_by', 'status']

class AlumniTalkSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True)
    created_by_name = serializers.CharField(source='created_by.username', read_only=True)
    approved_by_name = serializers.CharField(source='approved_by.username', read_only=True)

    class Meta:
        model = AlumniTalk
        fields = '__all__'
        read_only_fields = ['department', 'created_by', 'approved_by', 'status']

class AcademicTopperSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True)
    created_by_name = serializers.CharField(source='created_by.username', read_only=True)
    approved_by_name = serializers.CharField(source='approved_by.username', read_only=True)

    class Meta:
        model = AcademicTopper
        fields = '__all__'
        read_only_fields = ['department', 'created_by', 'approved_by', 'status']

class MOUSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True)
    created_by_name = serializers.CharField(source='created_by.username', read_only=True)
    approved_by_name = serializers.CharField(source='approved_by.username', read_only=True)

    class Meta:
        model = MOU
        fields = '__all__'
        read_only_fields = ['department', 'created_by', 'approved_by', 'status']

