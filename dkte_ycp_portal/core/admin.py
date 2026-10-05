from django.contrib import admin
from .models import DepartmentDocument, Student, Profile, Department, ExpertLecture, ExtracurricularActivity, Newsletter, Notice

admin.site.register(Profile)
admin.site.register(Department)
admin.site.register(ExpertLecture)
admin.site.register(ExtracurricularActivity)
admin.site.register(Newsletter)
admin.site.register(Notice)

admin.site.register(Student)

admin.site.register(DepartmentDocument)
