import os
import django
from datetime import datetime

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'dkte_ycp_portal.settings')
django.setup()

from django.contrib.auth.models import User
from core.models import (
    Department, Placement, IndustrialVisit, ExpertLecture, 
    AlumniTalk, AcademicTopper, MOU, CoCurricularActivity, ExtracurricularActivity
)

def run():
    dept = Department.objects.filter(code='CSE').first()
    if not dept:
        print("CSE Department not found!")
        return

    admin_user = User.objects.filter(is_superuser=True).first() or User.objects.first()
    print(f"Target department: {dept.name} ({dept.code}), author: {admin_user.username}")

    # 1. PLACEMENTS (AY 2025-26 / Batch 2026)
    placements_data = [
        {"student_name": "Varad Arun Sankpal", "company_name": "Paarsh InfoTech Pvt Ltd, Pune", "package": "3.0 LPA", "year": 2026, "academic_year": "2025-26"},
        {"student_name": "Sakshi Vishal Shinde", "company_name": "Paarsh InfoTech Pvt Ltd, Pune", "package": "3.0 LPA", "year": 2026, "academic_year": "2025-26"},
        {"student_name": "Shravani Mahavir Patil", "company_name": "Paarsh InfoTech Pvt Ltd, Pune", "package": "3.0 LPA", "year": 2026, "academic_year": "2025-26"},
        {"student_name": "Anushka Ranjit Powar", "company_name": "Paarsh InfoTech Pvt Ltd, Pune", "package": "3.0 LPA", "year": 2026, "academic_year": "2025-26"},
        {"student_name": "Simran Aslam Shaikh", "company_name": "Paarsh InfoTech Pvt Ltd, Pune", "package": "3.0 LPA", "year": 2026, "academic_year": "2025-26"},
        {"student_name": "Shravani Tejaskumar Nalla", "company_name": "Paarsh InfoTech Pvt Ltd, Pune", "package": "3.0 LPA", "year": 2026, "academic_year": "2025-26"},
        {"student_name": "Selected Candidate", "company_name": "L & T Defence, Pune", "package": "3.5 LPA", "year": 2026, "academic_year": "2025-26"},
        {"student_name": "Selected Candidate", "company_name": "Aarah InfoTech Pvt Ltd, Pune", "package": "3.0 LPA", "year": 2026, "academic_year": "2025-26"},
    ]
    p_count = 0
    for p in placements_data:
        obj, created = Placement.objects.get_or_create(
            department=dept,
            student_name=p["student_name"],
            company_name=p["company_name"],
            defaults={
                "package": p["package"],
                "year": p["year"],
                "academic_year": p["academic_year"],
                "status": "APPROVED",
                "created_by": admin_user,
                "approved_by": admin_user
            }
        )
        if created: p_count += 1
    print(f"Placements added: {p_count}")

    # 2. INDUSTRIAL VISITS (8 Visits)
    visits_data = [
        {"name_of_industry": "tCognition Consultancy Pvt. Ltd., Kolhapur", "date_of_visit": "2024-07-18", "relevant_to_course": "Database Management System", "year_semester": "Class III", "no_of_beneficiary": 65},
        {"name_of_industry": "Biyani Technology, Kolhapur", "date_of_visit": "2024-10-15", "relevant_to_course": "Capstone Project", "year_semester": "Class III & V", "no_of_beneficiary": 70},
        {"name_of_industry": "Kallappanna Awade Jawahar Shetkari Sahakari Sakhar Karkhana Ltd., Hupari", "date_of_visit": "2024-08-13", "relevant_to_course": "Data Structure using C", "year_semester": "Class III", "no_of_beneficiary": 62},
        {"name_of_industry": "National Informatics Centre (NIC), Sangli", "date_of_visit": "2025-01-21", "relevant_to_course": "Data Communication & Computer Network", "year_semester": "Class IV", "no_of_beneficiary": 60},
        {"name_of_industry": "Walstar Technology, Kolhapur", "date_of_visit": "2025-01-02", "relevant_to_course": "Web Application Development using PHP", "year_semester": "Class IV", "no_of_beneficiary": 58},
        {"name_of_industry": "iGAP Technologies Pvt. Ltd., Kolhapur", "date_of_visit": "2025-02-14", "relevant_to_course": "Python Programming", "year_semester": "Class VI", "no_of_beneficiary": 64},
        {"name_of_industry": "Biyani Technology, Kolhapur", "date_of_visit": "2025-07-07", "relevant_to_course": "Data Structure using C", "year_semester": "Class III", "no_of_beneficiary": 65},
        {"name_of_industry": "Kallappanna Awade Jawahar Shetkari Sahakari Sakhar Karkhana Ltd., Hupari", "date_of_visit": "2025-09-24", "relevant_to_course": "Database Management System", "year_semester": "Class III", "no_of_beneficiary": 66},
    ]
    iv_count = 0
    for iv in visits_data:
        obj, created = IndustrialVisit.objects.get_or_create(
            department=dept,
            name_of_industry=iv["name_of_industry"],
            date_of_visit=datetime.strptime(iv["date_of_visit"], "%Y-%m-%d").date(),
            defaults={
                "relevant_to_course": iv["relevant_to_course"],
                "year_semester": iv["year_semester"],
                "no_of_beneficiary": iv["no_of_beneficiary"],
                "academic_year": "2025-26",
                "name_of_coordinator": "Mr. R. A. Hatgine",
                "status": "APPROVED",
                "created_by": admin_user,
                "approved_by": admin_user
            }
        )
        if created: iv_count += 1
    print(f"Industrial visits added: {iv_count}")

    # 3. EXPERT LECTURES (12 Lectures)
    lectures_data = [
        {"expert_name": "Mr. Kamal K. Sharma", "topic": "Idea To Impact", "date_of_lecture": "2025-09-26", "year_semester": "Class V", "number_of_students_attended": 65, "name_of_coordinator": "Ms. S. S. Mali"},
        {"expert_name": "Mr. Sourabh D. Khanj", "topic": "Generative AI Tools", "date_of_lecture": "2025-09-20", "year_semester": "Class III", "number_of_students_attended": 70, "name_of_coordinator": "Mr. M. J. Kanase"},
        {"expert_name": "Mr. Akshay Bhore", "topic": "Cyber Security", "date_of_lecture": "2025-08-22", "year_semester": "Class III", "number_of_students_attended": 68, "name_of_coordinator": "Mr. R. A. Hatgine"},
        {"expert_name": "Mr. Atharv Kadam", "topic": "AI Technology, Robotics and IOT", "date_of_lecture": "2025-08-13", "year_semester": "Class III", "number_of_students_attended": 64, "name_of_coordinator": "Ms. P. N. Patil"},
        {"expert_name": "Ms. Tejashri B. Rote", "topic": "Learn Start-Up & Minimum Viable Product (MVP)", "date_of_lecture": "2025-08-08", "year_semester": "Class III", "number_of_students_attended": 62, "name_of_coordinator": "Mrs. D. A. Bhosale"},
        {"expert_name": "Mr. Avinash Sakat", "topic": "Personality Development & Professional Grooming", "date_of_lecture": "2025-03-15", "year_semester": "Class IV", "number_of_students_attended": 72, "name_of_coordinator": "Mr. S. R. Rasal"},
        {"expert_name": "Mr. N. D. Patil", "topic": "Data Communication and Computer Network", "date_of_lecture": "2025-01-18", "year_semester": "Class IV", "number_of_students_attended": 60, "name_of_coordinator": "Ms. P. P. Mali"},
        {"expert_name": "Mr. Ankush Pol", "topic": "Web Based Application Development With PHP", "date_of_lecture": "2025-01-17", "year_semester": "Class VI", "number_of_students_attended": 66, "name_of_coordinator": "Mrs. S. N. Kumbhar"},
        {"expert_name": "Prakash Kamble", "topic": "Python Programming Masterclass", "date_of_lecture": "2025-01-17", "year_semester": "Class IV", "number_of_students_attended": 65, "name_of_coordinator": "Ms. S. B. Ketkale"},
        {"expert_name": "Mr. Shailesh Dinde", "topic": "Data Structure using C", "date_of_lecture": "2024-10-17", "year_semester": "Class III", "number_of_students_attended": 63, "name_of_coordinator": "Mr. M. J. Kanase"},
        {"expert_name": "Dr. P. M. Gavali", "topic": "Prompt Engineering with Large Language Models", "date_of_lecture": "2024-09-27", "year_semester": "Class VI", "number_of_students_attended": 75, "name_of_coordinator": "Mr. R. A. Hatgine"},
        {"expert_name": "Mr. Aniket Dange", "topic": "Digital Marketing & Cyber Security", "date_of_lecture": "2024-08-22", "year_semester": "Class VI", "number_of_students_attended": 70, "name_of_coordinator": "Ms. S. M. Ruge"},
    ]
    el_count = 0
    for el in lectures_data:
        obj, created = ExpertLecture.objects.get_or_create(
            department=dept,
            expert_name=el["expert_name"],
            topic=el["topic"],
            date_of_lecture=datetime.strptime(el["date_of_lecture"], "%Y-%m-%d").date(),
            defaults={
                "year_semester": el["year_semester"],
                "number_of_students_attended": el["number_of_students_attended"],
                "name_of_coordinator": el["name_of_coordinator"],
                "academic_year": "2025-26",
                "status": "APPROVED",
                "created_by": admin_user,
                "approved_by": admin_user
            }
        )
        if created: el_count += 1
    print(f"Expert lectures added: {el_count}")

    # 4. ALUMNI TALKS (4 Sessions)
    alumni_data = [
        {"alumni_name": "Mr. Aditya Bora", "topic": "Career Transition to Tech Leadership & Startup Culture", "date_of_talk": "2025-09-15", "target_audience": "Third Year", "number_of_students_attended": 68, "name_of_coordinator": "Mr. R. A. Hatgine", "designation_organization": "Senior Engineer, Tech Enterprise", "passout_batch": "2020"},
        {"alumni_name": "Mr. Ankit Munot", "topic": "Modern Web Architectures & Cloud Microservices", "date_of_talk": "2025-09-15", "target_audience": "Third Year", "number_of_students_attended": 68, "name_of_coordinator": "Mr. M. J. Kanase", "designation_organization": "Full Stack Lead, FinTech Solutions", "passout_batch": "2020"},
        {"alumni_name": "Mr. Kiran Madake", "topic": "Cracking Off-Campus Engineering Placements & Coding Interviews", "date_of_talk": "2025-08-20", "target_audience": "Second Year", "number_of_students_attended": 72, "name_of_coordinator": "Mrs. D. A. Bhosale", "designation_organization": "Software Engineer, MNC", "passout_batch": "2021"},
        {"alumni_name": "Mr. Parth Shinge", "topic": "DevOps & Production Deployment Best Practices", "date_of_talk": "2025-08-20", "target_audience": "Second Year", "number_of_students_attended": 72, "name_of_coordinator": "Ms. S. B. Ketkale", "designation_organization": "Cloud DevOps Specialist", "passout_batch": "2021"},
    ]
    at_count = 0
    for at in alumni_data:
        obj, created = AlumniTalk.objects.get_or_create(
            department=dept,
            alumni_name=at["alumni_name"],
            topic=at["topic"],
            date_of_talk=datetime.strptime(at["date_of_talk"], "%Y-%m-%d").date(),
            defaults={
                "target_audience": at["target_audience"],
                "number_of_students_attended": at["number_of_students_attended"],
                "name_of_coordinator": at["name_of_coordinator"],
                "designation_organization": at["designation_organization"],
                "passout_batch": at["passout_batch"],
                "academic_year": "2025-26",
                "status": "APPROVED",
                "created_by": admin_user,
                "approved_by": admin_user
            }
        )
        if created: at_count += 1
    print(f"Alumni talks added: {at_count}")

    # 5. ACADEMIC TOPPERS (15 Students - Summer 2026 Exam)
    toppers_data = [
        # First Year
        {"exam_name": "Summer 2026 Exam", "class_year": "First Year", "rank": "I", "student_name": "KUMBHAR PADMAJA MADHUKAR", "percentage": "93.53%"},
        {"exam_name": "Summer 2026 Exam", "class_year": "First Year", "rank": "II", "student_name": "SHINDE MANTHAN MAHESH", "percentage": "93.06%"},
        {"exam_name": "Summer 2026 Exam", "class_year": "First Year", "rank": "III", "student_name": "POTDAR BHAKTI AVDHUT", "percentage": "92.00%"},
        # Second Year (A)
        {"exam_name": "Summer 2026 Exam", "class_year": "Second Year (A)", "rank": "I", "student_name": "BABAR SHREYA DEEPAK", "percentage": "95.18%"},
        {"exam_name": "Summer 2026 Exam", "class_year": "Second Year (A)", "rank": "II", "student_name": "MAGDUM SNEHAL MAHAVIR", "percentage": "94.00%"},
        {"exam_name": "Summer 2026 Exam", "class_year": "Second Year (A)", "rank": "III", "student_name": "CHOUGULE AARTI RAMESH", "percentage": "91.41%"},
        # Second Year (B)
        {"exam_name": "Summer 2026 Exam", "class_year": "Second Year (B)", "rank": "I", "student_name": "SURYAVANSHI ATHARV MILIND", "percentage": "95.65%"},
        {"exam_name": "Summer 2026 Exam", "class_year": "Second Year (B)", "rank": "II", "student_name": "VADGAVE SAKSHI SUNIL", "percentage": "94.59%"},
        {"exam_name": "Summer 2026 Exam", "class_year": "Second Year (B)", "rank": "III", "student_name": "MINCHE ASHWINI POPAT", "percentage": "92.47%"},
        # Third Year (A)
        {"exam_name": "Summer 2026 Exam", "class_year": "Third Year (A)", "rank": "I", "student_name": "INGALE DIVYA SATISH", "percentage": "98.00%"},
        {"exam_name": "Summer 2026 Exam", "class_year": "Third Year (A)", "rank": "II", "student_name": "KANDALGE SEJAL VIJAY", "percentage": "97.53%"},
        {"exam_name": "Summer 2026 Exam", "class_year": "Third Year (A)", "rank": "III", "student_name": "AMBEKAR PRIYA SATISH", "percentage": "97.42%"},
        # Third Year (B)
        {"exam_name": "Summer 2026 Exam", "class_year": "Third Year (B)", "rank": "I", "student_name": "YADAV SANKET SHIVAJI", "percentage": "96.35%"},
        {"exam_name": "Summer 2026 Exam", "class_year": "Third Year (B)", "rank": "II", "student_name": "PATIL TANMAYI KIRAN", "percentage": "96.24%"},
        {"exam_name": "Summer 2026 Exam", "class_year": "Third Year (B)", "rank": "III", "student_name": "NADAF RAMIJA MUNIRAHAMAD", "percentage": "96.00%"},
    ]
    top_count = 0
    for t in toppers_data:
        obj, created = AcademicTopper.objects.get_or_create(
            department=dept,
            class_year=t["class_year"],
            student_name=t["student_name"],
            defaults={
                "exam_name": t["exam_name"],
                "rank": t["rank"],
                "percentage": t["percentage"],
                "academic_year": "2025-26",
                "status": "APPROVED",
                "created_by": admin_user,
                "approved_by": admin_user
            }
        )
        if created: top_count += 1
    print(f"Academic toppers added: {top_count}")

    # 6. MOUs (10 Industry Partnerships)
    mou_data = [
        {"company_name": "Domain Computers, Kolhapur", "start_date": "2021-01-25", "validity_duration": "5 Years", "objective_scope": "Technical Training, Student Project Guidance, Industrial Placement Assistance"},
        {"company_name": "NetSoft, Kolhapur", "start_date": "2021-03-24", "validity_duration": "5 Years", "objective_scope": "Software Training, Faculty Development Programs, Curriculum Feedback"},
        {"company_name": "ProCom Enterprises, Ichalkaranji", "start_date": "2024-01-05", "validity_duration": "5 Years", "objective_scope": "Full Stack Development Workshops & Industry Sponsored Capstone Projects"},
        {"company_name": "StroSoft Technology, Ichalkaranji", "start_date": "2023-09-27", "validity_duration": "5 Years", "objective_scope": "Technology Transfer, Hands-on Training & Student Internships"},
        {"company_name": "IIT Industrial Automation Training, Sangli", "start_date": "2022-08-05", "validity_duration": "5 Years", "objective_scope": "Industrial Automation, Embedded Systems & IoT Practical Training"},
        {"company_name": "Trichulin Business Ventures Pvt. Ltd., Kolhapur", "start_date": "2021-01-25", "validity_duration": "5 Years", "objective_scope": "Innovation Incubator, Startup Mentorship & Entrepreneurship Sessions"},
        {"company_name": "Galexy Network, Jaysingpur", "start_date": "2021-03-26", "validity_duration": "5 Years", "objective_scope": "Computer Hardware, Networking Infrastructure & Lab Skill Support"},
        {"company_name": "Ascent Pro Technologies, Jaysingpur", "start_date": "2021-03-26", "validity_duration": "5 Years", "objective_scope": "Advanced IT Certification, Corporate Soft Skills & Placement Drives"},
        {"company_name": "Multispark Technologies, Kolhapur", "start_date": "2026-02-20", "end_date": "2030-02-20", "validity_duration": "4 Years (2026-2030)", "objective_scope": "AI, Cloud Computing, Joint Research & Student Live Projects"},
        {"company_name": "iGAP Technologies Private Limited, Kolhapur", "start_date": "2026-02-20", "end_date": "2030-02-20", "validity_duration": "4 Years (2026-2030)", "objective_scope": "Industrial Internships, Professional Certification & Joint Workshops"},
    ]
    mou_count = 0
    for m in mou_data:
        obj, created = MOU.objects.get_or_create(
            department=dept,
            company_name=m["company_name"],
            defaults={
                "start_date": datetime.strptime(m["start_date"], "%Y-%m-%d").date(),
                "end_date": datetime.strptime(m["end_date"], "%Y-%m-%d").date() if "end_date" in m else None,
                "validity_duration": m["validity_duration"],
                "objective_scope": m["objective_scope"],
                "academic_year": "2025-26",
                "status": "APPROVED",
                "created_by": admin_user,
                "approved_by": admin_user
            }
        )
        if created: mou_count += 1
    print(f"MOUs added: {mou_count}")

    # 7. CO-CURRICULAR & STUDENT COMPETITIONS
    events_data = [
        {"type_of_activity": "Tech-Pursuit Coding Competition", "participant_name": "Sakshi Vadgave, Shreeya Wadikar, Shravani Dambe, Arsha Gandhi", "date": "2025-09-17", "organizing_body": "CSE Department Student Association"},
        {"type_of_activity": "Tech-Hub: AI Quiz Battle", "participant_name": "Snehal Bhikappa Patil", "date": "2025-08-16", "organizing_body": "YCP Tech-Hub"},
        {"type_of_activity": "Tech-Hub: Nexitrove Exhibition", "participant_name": "Second & Third Year Students", "date": "2025-02-06", "organizing_body": "Tech-Hub YCP"},
        {"type_of_activity": "WebAI Hackathon", "participant_name": "Manasi Arasgonada", "date": "2025-09-07", "organizing_body": "Institute AI Club"},
        {"type_of_activity": "Code-War Algorithm Challenge", "participant_name": "Suyash Patil", "date": "2025-09-16", "organizing_body": "CSE Department Coding Club"},
        {"type_of_activity": "Annual Project Competition", "participant_name": "Prithviraj Patil, Shreeniket Kusanale, Rutuja Mane, Anjali Patil, Atharv Mali, Sahil Pawar, Atharv Jadhav", "date": "2025-03-15", "organizing_body": "DKTE YCP Polytechnic"},
        {"type_of_activity": "Idea Pitching Competition", "participant_name": "Ayyan Imtiyaj Shirgave, Gous Dadaso Bahurupi, Umar Sadik Shaikh, Trupti Kailas Varma", "date": "2025-02-15", "organizing_body": "Entrepreneurship Development Cell (EDC)"},
        {"type_of_activity": "Inter-Department Debate Competition", "participant_name": "Sadiya Biragdar", "date": "2025-10-07", "organizing_body": "Cultural & Literary Club"},
    ]
    ev_count = 0
    for ev in events_data:
        obj, created = CoCurricularActivity.objects.get_or_create(
            department=dept,
            type_of_activity=ev["type_of_activity"],
            participant_name=ev["participant_name"],
            defaults={
                "date": datetime.strptime(ev["date"], "%Y-%m-%d").date(),
                "organizing_body": ev["organizing_body"],
                "academic_year": "2025-26",
                "award_prize": "Participant / Winner",
                "status": "APPROVED",
                "created_by": admin_user,
                "approved_by": admin_user
            }
        )
        if created: ev_count += 1
    print(f"Co-curricular events added: {ev_count}")

    print("Successfully seeded all 2025-26 CSE records!")

if __name__ == '__main__':
    run()
