from django.urls import path, include
from django.views.generic import TemplateView
from django.views.decorators.csrf import ensure_csrf_cookie
from core import views
from rest_framework.routers import DefaultRouter

router = DefaultRouter()
router.register(r'expert-lectures', views.ExpertLectureViewSet, basename='expert-lecture')
router.register(r'industrial-visits', views.IndustrialVisitViewSet, basename='industrial-visit')
router.register(r'cocurricular', views.CoCurricularActivityViewSet, basename='cocurricular')
router.register(r'extracurricular', views.ExtracurricularActivityViewSet, basename='extracurricular')
router.register(r'students', views.StudentViewSet, basename='student')
router.register(r'department-documents', views.DepartmentDocumentViewSet, basename='department-document')
router.register(r'department-updates', views.DepartmentUpdateViewSet, basename='department-update')
router.register(r'faculties', views.FacultyViewSet, basename='faculty')
router.register(r'placements', views.PlacementViewSet, basename='placement')
router.register(r'alumni-talks', views.AlumniTalkViewSet, basename='alumni-talk')
router.register(r'academic-toppers', views.AcademicTopperViewSet, basename='academic-topper')
router.register(r'mous', views.MOUViewSet, basename='mou')

urlpatterns = [
    path('api/', include(router.urls)),

    # Frontend SPA Entry point
    path('', ensure_csrf_cookie(TemplateView.as_view(template_name='index.html')), name='home'),
    
    # Auth APIs
    path('api/auth/login/', views.api_login, name='api_login'),
    path('api/auth/logout/', views.api_logout, name='api_logout'),
    path('api/auth/change-password/', views.change_my_password, name='change_my_password'),
    path('api/auth/status/', views.api_user_status, name='api_user_status'),
    
    # Public & general endpoints
    path('api/departments/', views.get_departments, name='get_departments'),
    path('api/departments/<str:code>/', views.get_department_detail, name='get_department_detail'),
    path('api/departments/<str:code>/activities/', views.get_department_activities, name='get_department_activities'),
    path('api/public/global_items/', views.get_public_global_items, name='get_public_global_items'),
    path('api/contact/', views.submit_contact, name='submit_contact'),
    path('api/staff/submissions/', views.get_staff_submissions, name='get_staff_submissions'),
        
    # Staff / Admin endpoints
    path('api/departments/<int:dept_id>/update/', views.update_department_details, name='update_department_details'),
    path('api/departments/<int:dept_id>/add/<str:model_type>/', views.add_department_item, name='add_department_item'),
    path('api/items/<str:model_type>/<int:item_id>/', views.manage_department_item, name='manage_department_item'),
    
    # Super Admin specific endpoints
            path('api/admin/stats/', views.get_admin_dashboard_stats, name='get_admin_dashboard_stats'),
    path('api/office/global_items/', views.get_global_items, name='get_global_items'),
    path('api/office/add/<str:model_type>/', views.add_global_item, name='add_global_item'),
    path('api/office/update/<str:model_type>/<int:item_id>/', views.update_global_item, name='update_global_item'),

    path('api/admin/departments/', views.admin_manage_department, name='admin_manage_department_create'),
    path('api/admin/departments/<int:dept_id>/', views.admin_manage_department, name='admin_manage_department'),
    path('api/admin/staff/', views.admin_manage_staff, name='admin_manage_staff_list_create'),
    path('api/admin/staff/<int:staff_id>/', views.admin_manage_staff, name='admin_manage_staff'),
    path('api/admin/backup/', views.backup_database, name='backup_database'),
]
