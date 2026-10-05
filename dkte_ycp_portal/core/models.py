from django.db import models
from django.contrib.auth.models import User
from django.utils import timezone


class ApprovalBaseModel(models.Model):
    STATUS_CHOICES = [
        ('DRAFT', 'Draft'),
        ('PENDING_HOD', 'Pending HOD Approval'),
        ('APPROVED', 'Approved'),
        ('REJECTED', 'Rejected'),
    ]
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='DRAFT')
    rejection_reason = models.TextField(blank=True, null=True)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name="%(class)s_created")
    approved_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name="%(class)s_approved")

    class Meta:
        abstract = True

class Department(models.Model):
    name = models.CharField(max_length=100)
    code = models.CharField(max_length=20, unique=True)
    logo = models.ImageField(upload_to='departments/logos/', blank=True, null=True)
    banner = models.ImageField(upload_to='departments/banners/', blank=True, null=True)
    vision = models.TextField(blank=True, null=True)
    mission = models.TextField(blank=True, null=True)
    overview = models.TextField(blank=True, null=True)
    time_table_pdf = models.FileField(upload_to='departments/timetables/', blank=True, null=True)
    academic_calendar_pdf = models.FileField(upload_to='departments/calendars/', blank=True, null=True)

    def __str__(self):
        return f"{self.name} ({self.code})"

class Profile(models.Model):
    ROLE_CHOICES = [('MAIN_ADMIN', 'Main Admin'), ('PRINCIPAL', 'Principal'), ('OFFICE_DEAN', 'Office Dean'), ('HOD', 'Head of Department'), ('FACULTY', 'Faculty'), ('EDITOR', 'Editor'), ('STUDENT', 'Student')]
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default='STAFF')
    department = models.ForeignKey(Department, on_delete=models.SET_NULL, blank=True, null=True, related_name='staff_profiles')

    def __str__(self):
        return f"{self.user.username} - {self.role} ({self.department.code if self.department else 'Global'})"

class Faculty(ApprovalBaseModel):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='faculty')
    name = models.CharField(max_length=100)
    designation = models.CharField(max_length=100)
    qualification = models.CharField(max_length=100)
    experience = models.CharField(max_length=50) # e.g. "10 years"
    email = models.EmailField(blank=True, null=True)
    photo = models.ImageField(upload_to='faculty/photos/', blank=True, null=True)
    is_hod = models.BooleanField(default=False)

    class Meta:
        verbose_name_plural = "Faculty Members"

    def __str__(self):
        return f"{self.name} - {self.designation} ({self.department.code})"

    def save(self, *args, **kwargs):
        if self.is_hod and self.status == 'APPROVED':
            Faculty.objects.filter(department=self.department, is_hod=True).exclude(pk=self.pk).update(is_hod=False)
        super().save(*args, **kwargs)

class Laboratory(models.Model):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='laboratories')
    name = models.CharField(max_length=100)
    equipment = models.TextField(blank=True, null=True, help_text="List of equipment")
    image = models.ImageField(upload_to='labs/', blank=True, null=True)

    class Meta:
        verbose_name_plural = "Laboratories"

    def __str__(self):
        return f"{self.name} ({self.department.code})"

class Newsletter(models.Model):
    STATUS_CHOICES = [
        ('PENDING', 'Pending Approval'),
        ('APPROVED', 'Approved'),
        ('REJECTED', 'Rejected'),
    ]
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='newsletters')
    title = models.CharField(max_length=200)
    banner_image = models.ImageField(upload_to='newsletters/banners/', blank=True, null=True)
    description = models.TextField()
    event_details = models.TextField(blank=True, null=True)
    pdf_attachment = models.FileField(upload_to='newsletters/pdfs/', blank=True, null=True)
    publish_date = models.DateField(default=timezone.now)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')

    def __str__(self):
        return f"{self.title} - {self.department.code} ({self.status})"

class Event(models.Model):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='events')
    title = models.CharField(max_length=200)
    description = models.TextField()
    date = models.DateField()
    image = models.ImageField(upload_to='events/', blank=True, null=True)

    def __str__(self):
        return f"{self.title} ({self.department.code})"

class Workshop(models.Model):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='workshops')
    title = models.CharField(max_length=200)
    resource_person = models.CharField(max_length=100)
    date = models.DateField()
    image = models.ImageField(upload_to='workshops/', blank=True, null=True)

    def __str__(self):
        return f"{self.title} ({self.department.code})"

class Seminar(models.Model):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='seminars')
    title = models.CharField(max_length=200)
    speaker = models.CharField(max_length=100)
    date = models.DateField()
    description = models.TextField(blank=True, null=True)

    def __str__(self):
        return f"{self.title} ({self.department.code})"

class IndustrialVisit(ApprovalBaseModel):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='industrial_visits')
    date_of_visit = models.DateField(null=True, blank=True)
    year_semester = models.CharField(max_length=50, blank=True, null=True)
    name_of_industry = models.CharField(max_length=255, default='Unknown')
    name_of_coordinator = models.CharField(max_length=150, blank=True, null=True)
    no_of_beneficiary = models.IntegerField(default=0)
    relevant_to_course = models.CharField(max_length=255, blank=True, null=True)
    mapping_po_pso = models.CharField(max_length=255, blank=True, null=True)

    def __str__(self):
        return f"Visit to {self.name_of_industry} ({self.department.code})"

class Placement(ApprovalBaseModel):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='placements')
    student_name = models.CharField(max_length=100)
    company_name = models.CharField(max_length=100)
    package = models.CharField(max_length=50) # e.g. "4.2 LPA"
    photo = models.ImageField(upload_to='placements/', blank=True, null=True)
    year = models.IntegerField(default=2026)

    def __str__(self):
        return f"{self.student_name} placed in {self.company_name} ({self.department.code})"

class StudentAchievement(models.Model):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='student_achievements')
    student_name = models.CharField(max_length=100)
    achievement_details = models.TextField()
    image = models.ImageField(upload_to='achievements/students/', blank=True, null=True)

    def __str__(self):
        return f"{self.student_name} Achievement ({self.department.code})"

class FacultyAchievement(models.Model):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='faculty_achievements')
    faculty_name = models.CharField(max_length=100)
    achievement_details = models.TextField()
    image = models.ImageField(upload_to='achievements/faculty/', blank=True, null=True)

    def __str__(self):
        return f"{self.faculty_name} Achievement ({self.department.code})"

class GalleryImage(models.Model):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='gallery_images')
    title = models.CharField(max_length=150, blank=True, null=True)
    image = models.ImageField(upload_to='gallery/')

    def __str__(self):
        return f"Gallery image {self.id} ({self.department.code})"

class Notice(models.Model):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='notices', null=True, blank=True)
    title = models.CharField(max_length=200)
    content = models.TextField()
    date = models.DateField(default=timezone.now)
    file_attachment = models.FileField(upload_to='notices/files/', blank=True, null=True)
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return f"{self.title} ({self.department.code})"

class Download(models.Model):
    CATEGORY_CHOICES = [
        ('NOTES', 'Notes'),
        ('SYLLABUS', 'Syllabus'),
        ('PAPERS', 'Previous Question Papers'),
    ]
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='downloads', null=True, blank=True)
    title = models.CharField(max_length=200)
    category = models.CharField(max_length=20, choices=CATEGORY_CHOICES)
    file = models.FileField(upload_to='downloads/')

    def __str__(self):
        return f"{self.title} - {self.category} ({self.department.code})"

class ContactMessage(models.Model):
    department = models.ForeignKey(Department, on_delete=models.SET_NULL, blank=True, null=True, related_name='contact_messages')
    name = models.CharField(max_length=100)
    email = models.EmailField()
    subject = models.CharField(max_length=150)
    message = models.TextField()
    submitted_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Message from {self.name} about {self.subject}"

class ActivityLog(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='activities')
    action = models.CharField(max_length=255)
    timestamp = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.user.username}: {self.action} at {self.timestamp}"

class Student(models.Model):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='students')
    class_name = models.CharField(max_length=50, default='FY') # Replacing year_semester
    roll_no = models.IntegerField(default=0) # Replacing roll_number
    enroll_no = models.CharField(max_length=50, blank=True, null=True) # Replacing enrollment_number
    name = models.CharField(max_length=100, default='Unknown') # Replacing student_name
    address = models.TextField(blank=True, null=True)
    contact_no = models.CharField(max_length=20, blank=True, null=True)
    parents_no = models.CharField(max_length=20, blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True, null=True)

    class Meta:
        ordering = ['class_name', 'roll_no']

    def __str__(self):
        return f"{self.roll_no} - {self.name} ({self.class_name})"

class ProgramOutcome(models.Model):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='program_outcomes')
    po_code = models.CharField(max_length=10) # e.g., 'PO1'
    description = models.TextField()

    def __str__(self):
        return f"{self.po_code} - {self.department.code}"

class ExpertLecture(ApprovalBaseModel):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='expert_lectures')
    name_of_expert = models.CharField(max_length=150)
    date_of_lecture = models.DateField()
    topic = models.CharField(max_length=255)
    year_semester = models.CharField(max_length=50)
    number_of_students_attended = models.IntegerField(default=0)
    name_of_coordinator = models.CharField(max_length=150)
    relevance_po_pso = models.CharField(max_length=255, blank=True, null=True)

    def __str__(self):
        return f"{self.topic} by {self.name_of_expert}"

class ExtracurricularActivity(ApprovalBaseModel):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='extracurricular_activities')
    date = models.DateField(null=True, blank=True)
    type_of_activity = models.CharField(max_length=255, default='Unknown')
    organizing_body = models.CharField(max_length=255, blank=True, null=True)
    name_and_enrollno = models.TextField(blank=True, null=True)
    award_prize = models.CharField(max_length=255, blank=True, null=True)
    relevance_po_pso = models.CharField(max_length=255, blank=True, null=True)
    student = models.ForeignKey(Student, on_delete=models.CASCADE, null=True, blank=True)
    award_prize_details = models.TextField(blank=True, null=True)

    def __str__(self):
        return f"{self.type_of_activity} - {self.student.student_name}"

class CoCurricularActivity(ApprovalBaseModel):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='cocurricular_activities')
    date = models.DateField(null=True, blank=True)
    type_of_activity = models.CharField(max_length=255, default='Unknown')
    organizing_body = models.CharField(max_length=255, blank=True, null=True)
    name_and_enrollno = models.TextField(blank=True, null=True)
    award_prize = models.CharField(max_length=255, blank=True, null=True)
    relevance_po_pso = models.CharField(max_length=255, blank=True, null=True)


class DepartmentDocument(ApprovalBaseModel):
    DOC_TYPES = [
        ('ACADEMIC_CALENDAR', 'Academic Calendar'),
        ('SYLLABUS', 'Syllabus'),
        ('TIME_TABLE', 'Time Table'),
    ]
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='documents')
    doc_type = models.CharField(max_length=50, choices=DOC_TYPES)
    title = models.CharField(max_length=150)
    file = models.FileField(upload_to='department_docs/')

    def __str__(self):
        return f"{self.title} ({self.get_doc_type_display()}) - {self.department.code}"


class DepartmentUpdate(ApprovalBaseModel):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='updates')
    vision = models.TextField(blank=True, null=True)
    mission = models.TextField(blank=True, null=True)
    overview = models.TextField(blank=True, null=True)
    time_table_pdf = models.FileField(upload_to='departments/timetables/', blank=True, null=True)
    academic_calendar_pdf = models.FileField(upload_to='departments/calendars/', blank=True, null=True)

    def __str__(self):
        return f"Update for {self.department.code} ({self.status})"
        
    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        if self.status == 'APPROVED':
            dept = self.department
            if self.vision: dept.vision = self.vision
            if self.mission: dept.mission = self.mission
            if self.overview: dept.overview = self.overview
            if self.time_table_pdf: dept.time_table_pdf = self.time_table_pdf
            if self.academic_calendar_pdf: dept.academic_calendar_pdf = self.academic_calendar_pdf
            dept.save()
