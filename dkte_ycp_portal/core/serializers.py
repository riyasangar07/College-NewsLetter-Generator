from rest_framework import serializers
from django.contrib.auth.models import User
from core.models import DepartmentUpdate, DepartmentDocument, Student, CoCurricularActivity, ExtracurricularActivity, Department, Profile, Faculty, Laboratory, Notice, Download, Event, Workshop, Seminar, IndustrialVisit, Placement, GalleryImage, Newsletter, StudentAchievement, FacultyAchievement, ActivityLog, ContactMessage

class UserSerializer(serializers.ModelSerializer):
    role = serializers.CharField(source='profile.role', read_only=True)
    department_id = serializers.IntegerField(source='profile.department.id', read_only=True, allow_null=True)
    department_code = serializers.CharField(source='profile.department.code', read_only=True, allow_null=True)

    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'role', 'department_id', 'department_code']

class DepartmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Department
        fields = '__all__'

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

class LaboratorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Laboratory
        fields = '__all__'

class NewsletterSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True)
    department_code = serializers.CharField(source='department.code', read_only=True)

    class Meta:
        model = Newsletter
        fields = '__all__'

class EventSerializer(serializers.ModelSerializer):
    class Meta:
        model = Event
        fields = '__all__'

class WorkshopSerializer(serializers.ModelSerializer):
    class Meta:
        model = Workshop
        fields = '__all__'

class SeminarSerializer(serializers.ModelSerializer):
    class Meta:
        model = Seminar
        fields = '__all__'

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

class StudentAchievementSerializer(serializers.ModelSerializer):
    class Meta:
        model = StudentAchievement
        fields = '__all__'

class FacultyAchievementSerializer(serializers.ModelSerializer):
    class Meta:
        model = FacultyAchievement
        fields = '__all__'

class GalleryImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = GalleryImage
        fields = '__all__'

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
