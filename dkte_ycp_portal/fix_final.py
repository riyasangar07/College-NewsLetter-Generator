import re

with open('static/js/app.js', 'r', encoding='utf8') as f:
    content = f.read()

# Just rip out everything from async function submitExpertLecture to the end of the file
index = content.find("async function submitExpertLecture")
if index != -1:
    content = content[:index]

replacement = """async function submitExpertLecture(event) {
    event.preventDefault();
    const form = event.target;
    const btn = document.getElementById('el-submit-btn');
    btn.disabled = true;
    btn.innerText = 'Submitting...';

    const payload = {
        name_of_expert: form.name_of_expert.value,
        date_of_lecture: form.date_of_lecture.value,
        topic: form.topic.value,
        year_semester: form.year_semester.value,
        number_of_students_attended: form.number_of_students_attended.value,
        name_of_coordinator: form.name_of_coordinator.value
    };

    try {
        const response = await fetch('/api/expert-lectures/', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRFToken': getCookie('csrftoken')
            },
            body: JSON.stringify(payload)
        });

        if (response.ok) {
            showToast('Expert Lecture submitted successfully to HOD!', 'success');
            form.reset();
        } else {
            const err = await response.json();
            showToast('Failed to submit: ' + JSON.stringify(err), 'error');
        }
    } catch (e) {
        showToast('Network error', 'error');
    } finally {
        btn.disabled = false;
        btn.innerText = 'Submit to HOD';
    }
}

async function loadHodPendingItems() {
    const list = document.getElementById('hod-pending-list');
    if (!list) return;

    try {
        const response = await fetch('/api/expert-lectures/?status=PENDING_HOD');
        if (!response.ok) throw new Error('Failed to fetch');
        const data = await response.json();

        if (data.length === 0) {
            list.innerHTML = `<div class="p-8 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl"><p class="text-slate-500">No pending items found.</p></div>`;
            return;
        }

        list.innerHTML = data.map(item => `
            <div class="p-4 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-900/50">
                <div class="flex justify-between items-start mb-2">
                    <div>
                        <span class="text-[10px] font-bold text-orange-500 bg-orange-500/10 px-2 py-0.5 rounded uppercase">Expert Lecture</span>
                        <h4 class="text-sm font-bold text-slate-800 dark:text-white mt-1">${item.topic}</h4>
                        <p class="text-xs text-slate-500 mt-1">Expert: <span class="font-semibold">${item.name_of_expert}</span> | Date: ${item.date_of_lecture}</p>
                        <p class="text-xs text-slate-500">Coordinator: ${item.name_of_coordinator} | Submitted By: ${item.created_by_name}</p>
                    </div>
                    <div class="flex gap-2">
                        <button onclick="approveExpertLecture(${item.id})" class="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-bold rounded-lg transition-colors">Approve</button>
                        <button onclick="rejectExpertLecture(${item.id})" class="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg transition-colors">Reject</button>
                    </div>
                </div>
            </div>
        `).join('');
    } catch (e) {
        list.innerHTML = `<p class="text-red-500">Error loading pending items.</p>`;
    }
}

async function approveExpertLecture(id) {
    if(!confirm('Are you sure you want to approve this and publish it?')) return;
    try {
        const response = await fetch(`/api/expert-lectures/${id}/approve/`, {
            method: 'POST',
            headers: {'X-CSRFToken': getCookie('csrftoken')}
        });
        if(response.ok) {
            showToast('Approved successfully!', 'success');
            loadHodPendingItems();
        } else {
            showToast('Failed to approve.', 'error');
        }
    } catch(e) {
        showToast('Error', 'error');
    }
}

async function rejectExpertLecture(id) {
    const reason = prompt("Please enter the reason for rejection:");
    if (reason === null) return;
    if (reason.trim() === "") {
        showToast("Reason is required to reject.", "error");
        return;
    }
    try {
        const response = await fetch(`/api/expert-lectures/${id}/reject/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRFToken': getCookie('csrftoken')
            },
            body: JSON.stringify({ reason: reason })
        });
        if(response.ok) {
            showToast('Rejected successfully.', 'success');
            loadHodPendingItems();
        } else {
            showToast('Failed to reject.', 'error');
        }
    } catch(e) {
        showToast('Error', 'error');
    }
}
"""
content += replacement

with open('static/js/app.js', 'w', encoding='utf8') as f:
    f.write(content)
