// ==========================================
// CONFIGURATION: ใส่ URL Web App ของคุณที่นี่
// ==========================================
const API_URL = "https://script.google.com/macros/s/AKfycbxfve5pnssPxnd0tJRKC9GfNwWW--GZW8WelcqEIt-H17XDv5h2bldYxiMv9mD4N5M/exec"; 
// ^ เปลี่ยน xxx เป็น URL ของคุณที่ได้จากการ Deploy

// Helper for API Call
async function apiCall(action, data = {}) {
    try {
        const response = await fetch(API_URL, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" }, // ใช้ text/plain เพื่อเลี่ยง CORS
            body: JSON.stringify({ action: action, data: data })
        });
        const result = await response.json();
        return result;
    } catch (error) {
        console.error("API Error:", error);
        Swal.fire('Connection Error', 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้', 'error');
        return null;
    }
}

var app = {
    user: null, 
    currentTripId: null, 
    currentTripStatus: null,
    currentIsOwner: false,
    charts: {}, 
    tripsData: [], 
    allEvents: [], 
    galleryImages: [],
    currentImageIndex: 0,
    mapInstance: null,
    tempProfileImg: null,
    tempEventImg: null,
    cropper: null,
    cropCallback: null,
    
    init: function() {
      var saved = localStorage.getItem('tripApp_vFinal_100');
      if(saved) { 
          this.user = JSON.parse(saved); 
          if(this.user.image) {
              setTimeout(function() {
                  var avatar = document.getElementById('user-avatar-small');
                  if(avatar) avatar.src = app.user.image;
              }, 500);
          }
          // ตรวจสอบ URL Params สำหรับ Invite Link
          const urlParams = new URLSearchParams(window.location.search);
          const inviteId = urlParams.get('tripId');
          
          if (inviteId && inviteId.trim() !== "") {
              this.handleInviteLink(inviteId.trim());
          } else {
              this.showTripList(); 
          }
      } else {
          this.switchView('viewLogin');
      }
    },

    doLogin: function() {
      var p = document.getElementById('loginPhone').value.trim();
      var pw = document.getElementById('loginPass').value.trim();
      if(!p || !pw) return Swal.fire('เตือน','กรุณากรอกข้อมูลให้ครบถ้วน','warning');
      Swal.fire({title:'กำลังเข้าสู่ระบบ...', didOpen:function(){Swal.showLoading()}});
      var self = this;
      
      apiCall('loginUser', {phone: p, password: pw}).then(function(res){
         Swal.close();
         if(!res) return;
         if(res.status === 'success'){ 
             self.user = res; 
             if(res.image) self.user.image = res.image;
             localStorage.setItem('tripApp_vFinal_100', JSON.stringify(self.user)); 
             
             const urlParams = new URLSearchParams(window.location.search);
             const inviteId = urlParams.get('tripId');
             if(inviteId && inviteId.trim() !== ""){
                 self.handleInviteLink(inviteId.trim());
             } else {
                 self.showTripList(); 
             }
         } else if(res.status === 'not_found') {
             Swal.fire({title: 'ไม่พบผู้ใช้', text: 'ต้องการสมัครสมาชิกใหม่หรือไม่?', icon: 'question', showCancelButton: true, confirmButtonText: 'สมัครสมาชิก', cancelButtonText: 'ยกเลิก'}).then(function(r){
                 if(r.isConfirmed) self.registerProcess(p,pw);
             });
         } else if(res.status === 'wrong_password') {
             Swal.fire('รหัสผ่านไม่ถูกต้อง', 'กรุณาตรวจสอบรหัสผ่านอีกครั้ง', 'error');
         } else {
             Swal.fire('เกิดข้อผิดพลาด', 'กรุณาลองใหม่ภายหลัง', 'error');
         }
      });
    },
    
    registerProcess: function(p,pw){
        var self = this;
        Swal.fire({input:'text',title:'ตั้งชื่อเล่นของคุณ'}).then(function(r){
            if(r.value){
                var name = r.value;
                Swal.fire({input:'email', title:'อีเมล (ถ้ามี)', showCancelButton:true}).then(function(r2){
                    var email = r2.value || "";
                    apiCall('registerUser', {phone: p, name: name, password: pw, email: email}).then(function(){
                        self.user={phone:p, name:name, email:email}; 
                        localStorage.setItem('tripApp_vFinal_100',JSON.stringify(self.user)); 
                        self.showTripList();
                    });
                });
            }
        });
    },
    
    logout: function(){
        Swal.fire({title: 'ออกจากระบบ?', showCancelButton: true, confirmButtonText: 'ใช่', confirmButtonColor: '#ed4956'}).then(function(r){
            if(r.isConfirmed){
                localStorage.removeItem('tripApp_vFinal_100');
                app.user = null;
                document.getElementById('loginPass').value = "";
                app.switchView('viewLogin');
            }
        });
    },
    
    forgotPasswordFlow: function() {
        var self = this;
        Swal.fire({title: 'ลืมรหัสผ่าน', text: 'กรุณากรอกอีเมลที่ผูกกับบัญชี', input: 'email', inputPlaceholder: 'your@email.com', showCancelButton: true, confirmButtonText: 'ส่งรหัส OTP', showLoaderOnConfirm: true, preConfirm: (email) => { return apiCall('requestPasswordReset', {email: email}); }}).then((result) => { if (result.isConfirmed) { var res = result.value; if(res === 'Sent') self.verifyOtpFlow(Swal.getInput().value); else if(res === 'EmailNotFound') Swal.fire('ไม่พบอีเมล','ไม่พบอีเมลนี้ในระบบ','error'); else Swal.fire('Error','เกิดข้อผิดพลาด','error'); } });
    },
    verifyOtpFlow: function(email) {
        var self = this;
        var html = '<div class="text-start"><small class="text-muted">รหัส OTP ถูกส่งไปที่ '+email+'</small><input id="reset-otp" class="form-control mb-2 text-center" placeholder="รหัส 6 หลัก" maxlength="6"><input type="password" id="reset-new-pass" class="form-control" placeholder="รหัสผ่านใหม่"></div>';
        Swal.fire({title: 'ตั้งรหัสผ่านใหม่', html: html, showCancelButton: true, confirmButtonText: 'ยืนยัน', preConfirm: () => { var otp = document.getElementById('reset-otp').value; var newPass = document.getElementById('reset-new-pass').value; if(!otp || !newPass) return Swal.showValidationMessage('กรุณากรอกข้อมูลให้ครบ'); return { otp: otp, newPass: newPass }; }}).then((r) => { if(r.isConfirmed) { Swal.fire({title:'กำลังบันทึก...', didOpen:()=>{Swal.showLoading()}}); apiCall('resetPasswordWithOTP', {email: email, otp: r.value.otp, newPass: r.value.newPass}).then((res) => { if(res === 'Success') Swal.fire('สำเร็จ', 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว กรุณาเข้าสู่ระบบใหม่', 'success'); else if(res === 'WrongOTP') Swal.fire('ผิดพลาด', 'รหัส OTP ไม่ถูกต้อง', 'error').then(()=>{ self.verifyOtpFlow(email); }); else Swal.fire('Error', 'เกิดข้อผิดพลาด', 'error'); }); } });
    },

    switchView: function(id) {
      var views = ['viewLogin','viewTripList','viewTimeline','viewDashboard','viewGallery','viewGlobalMap','viewProfile','viewMembers'];
      views.forEach(function(v){
          var el = document.getElementById(v);
          if(el) el.classList.add('hidden');
      });
      var target = document.getElementById(id);
      if(target) target.classList.remove('hidden');
    },
    goBack: function() { this.showTripList(); },

    handleInviteLink: function(tripId) {
        Swal.fire({title:'ตรวจสอบคำเชิญ...', didOpen:function(){Swal.showLoading()}});
        var self = this;
        apiCall('getTripInfoForInvite', {tripId: tripId}).then(function(tripInfo){
           Swal.close();
           if(!tripInfo) {
               window.history.replaceState({}, document.title, window.location.pathname);
               Swal.fire({title: 'ไม่พบทริป', text: 'ลิงก์อาจผิด หรือทริปถูกลบไปแล้ว', icon: 'error', timer: 2000, showConfirmButton: false}).then(function(){ self.showTripList(); });
               return;
           }
           Swal.fire({title: 'เข้าร่วมทริป?', text: 'คุณได้รับเชิญเข้าร่วม "' + tripInfo.name + '"', icon: 'question', showCancelButton: true, confirmButtonText: 'เข้าร่วม (Join)', cancelButtonText: 'ไม่สนใจ'}).then(function(r){
               window.history.replaceState({}, document.title, window.location.pathname);
               if(r.isConfirmed){ apiCall('userJoinViaLink', {tripId: tripId, phone: self.user.phone}).then(function(){ self.showTripList(); Swal.fire('สำเร็จ', 'คุณเข้าร่วมทริปแล้ว', 'success'); }); } 
               else { self.showTripList(); }
           });
        });
    },

    showTripList: function() {
      this.switchView('viewTripList');
      if(this.user && this.user.image) document.getElementById('user-avatar-small').src = this.user.image;
      var c = document.getElementById('tripListContainer');
      c.innerHTML = '<div class="text-center mt-5"><div class="spinner-border text-primary"></div></div>';
      var self = this;
      apiCall('getMyTrips', {phone: this.user.phone}).then(function(trips){
        self.tripsData = trips || [];
        self.renderTripList(self.tripsData);
      });
    },
    renderTripList: function(trips) {
      var c = document.getElementById('tripListContainer');
      if(trips.length===0) { c.innerHTML='<div class="text-center mt-5 text-muted">ยังไม่มีทริป กด + เพื่อสร้าง</div>'; return; }
      var pendingHtml = '', activeHtml = '';
      trips.forEach(function(t){
         if(t.memberStatus === 'Pending') {
             pendingHtml += '<div class="card p-3 mb-3 bg-white shadow-sm border-warning border-2" style="border-radius:12px;"><div class="d-flex justify-content-between align-items-center"><div><strong class="text-dark"><i class="fas fa-envelope text-warning"></i> ' + t.tripName + '</strong><div class="small text-muted">ได้รับเชิญเข้าร่วม</div></div><div class="d-flex gap-2"><button class="btn btn-sm btn-success rounded-pill px-3" onclick="app.respondInvite(\''+t.tripId+'\',\'accept\')">รับ</button><button class="btn btn-sm btn-outline-danger rounded-pill px-3" onclick="app.respondInvite(\''+t.tripId+'\',\'decline\')">ปัด</button></div></div></div>';
         } else {
             var b = t.isOwner ? '<span class="badge bg-primary-subtle text-primary border border-primary-subtle rounded-pill" style="font-size:10px;">My Trip</span>' : '<span class="badge bg-secondary-subtle text-secondary border border-secondary-subtle rounded-pill" style="font-size:10px;">Joined</span>';
             var s = t.status === 'Completed' ? '<span class="badge bg-danger-subtle text-danger border border-danger-subtle rounded-pill ms-1" style="font-size:10px;">จบแล้ว</span>' : '';
             activeHtml += '<div class="trip-item" onclick="app.openTrip(\''+t.tripId+'\',\''+t.tripName+'\',\''+t.status+'\', '+t.isOwner+')"><div class="d-flex flex-column"><div class="fw-bold text-dark mb-1" style="font-size:16px;">'+t.tripName+'</div><div class="d-flex align-items-center text-muted" style="font-size:12px;">'+b+s+'<span class="mx-2">•</span><i class="far fa-calendar me-1"></i> '+t.date+'</div></div><div class="text-muted"><i class="fas fa-chevron-right"></i></div></div>';
         }
      });
      c.innerHTML = (pendingHtml !== '' ? '<h6 class="text-warning fw-bold p-3 mb-0">🔔 คำเชิญที่รออยู่</h6>' + pendingHtml : '') + activeHtml;
    },
    filterTrips: function() { var term = document.getElementById('searchInput').value.toLowerCase(); var filtered = this.tripsData.filter(function(t){ return t.tripName.toLowerCase().includes(term) }); this.renderTripList(filtered); },
    respondInvite: function(tripId, action) { Swal.fire({title:'Processing...', didOpen:function(){Swal.showLoading()}}); var self = this; apiCall('respondInvite', {tripId: tripId, phone: this.user.phone, action: action}).then(function(res){ Swal.close(); self.showTripList(); }); },
    
    popupCreateTrip: function(){
        var self = this;
        var html = '<div class="text-start"><label class="small">ชื่อทริป</label><input id="new-trip-name" class="form-control mb-2" placeholder="เช่น ภูเก็ต 3 วัน"><label class="small">งบประมาณ (บาท)</label><input type="number" id="new-trip-budget" class="form-control" placeholder="0 = ไม่จำกัด"></div>';
        Swal.fire({title: 'สร้างทริปใหม่', html: html, showCancelButton: true, confirmButtonText: 'สร้าง', preConfirm: () => { var name = document.getElementById('new-trip-name').value; var budget = document.getElementById('new-trip-budget').value; if(!name) return Swal.showValidationMessage('กรุณาใส่ชื่อทริป'); return { name: name, budget: budget }; }}).then(function(r){ if(r.value) { apiCall('createNewTrip', {phone: self.user.phone, name: r.value.name, budget: r.value.budget}).then(function(){ self.showTripList(); }); } });
    },

    openTrip: function(id, name, status, isOwner) {
      this.currentTripId = id; 
      this.currentTripStatus = status;
      this.currentIsOwner = isOwner;
      document.getElementById('currentTripName').innerText = name;
      var headerRight = document.getElementById('timelineHeaderRight');
      var oldSetBtn = document.getElementById('btn-trip-settings');
      if(oldSetBtn) oldSetBtn.remove();
      if(isOwner && status !== 'Completed') {
          var btn = document.createElement('button');
          btn.id = 'btn-trip-settings';
          btn.className = 'header-icon-btn'; 
          btn.innerHTML = '<i class="fas fa-cog"></i>';
          btn.onclick = function() { app.openTripSettings() };
          headerRight.appendChild(btn);
      }
      document.getElementById('status-bar-timeline').classList.add('hidden');
      document.getElementById('vote-bar').classList.add('hidden'); 
      document.getElementById('actionButtons').style.display = 'flex';
      if (status === 'Completed') {
         document.getElementById('actionButtons').style.display = 'none';
         document.getElementById('status-bar-timeline').classList.remove('hidden');
      } else if (status === 'Closing') {
         document.getElementById('actionButtons').style.display = 'none'; 
         var voteBar = document.getElementById('vote-bar');
         voteBar.classList.remove('hidden'); 
         if (isOwner) {
             voteBar.innerHTML = '<p class="m-0 fw-bold text-dark"><i class="fas fa-clock"></i> รอสมาชิกตอบรับ...</p><small class="text-muted">เมื่อครบทุกคน ระบบจะปิดทริปอัตโนมัติ</small>';
         } else {
             voteBar.innerHTML = '<p class="mb-2 fw-bold text-dark"><i class="fas fa-exclamation-circle"></i> เจ้าของขอปิดทริป</p><div class="d-flex justify-content-center gap-2"><button class="btn btn-sm btn-success px-4" onclick="app.submitVote(\'Approve\')">ยอมรับ</button><button class="btn btn-sm btn-outline-danger px-4" onclick="app.submitVote(\'Reject\')">คัดค้าน</button></div><small class="text-muted d-block mt-2">ต้องยอมรับทุกคน ทริปจึงจะจบสมบูรณ์</small>';
         }
      }
      this.switchView('viewTimeline'); 
      this.loadTimeline();
    },
    openTripSettings: function() { var self = this; Swal.fire({title: 'จัดการทริป', showDenyButton: true, showCancelButton: true, confirmButtonText: '<i class="fas fa-qrcode"></i> Invite Link', denyButtonText: '<i class="fas fa-edit"></i> แก้ไขข้อมูล', cancelButtonText: 'ปิด'}).then(function(r){ if (r.isConfirmed) self.showInviteQR(); else if (r.isDenied) Swal.fire({title: 'แก้ไขข้อมูล', showDenyButton: true, showCancelButton: true, confirmButtonText: 'เปลี่ยนชื่อทริป', denyButtonText: 'ตั้งงบประมาณ', cancelButtonText: 'ลบทริป (Danger)'}).then(function(subR){ if(subR.isConfirmed) self.editTripName(); else if(subR.isDenied) self.editTripBudget(); else if(subR.dismiss === Swal.DismissReason.cancel) self.deleteTripConfirm(); }); }); },
    showInviteQR: function() { 
        Swal.fire({title:'Creating Link...', didOpen:function(){Swal.showLoading()}}); 
        apiCall('getInviteLink', {tripId: this.currentTripId}).then(function(link){ 
            Swal.close(); 
            var qrUrl = "https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=" + encodeURIComponent(link); 
            Swal.fire({title: 'เชิญเพื่อนเข้าร่วม', html: '<div class="mb-3"><img src="'+qrUrl+'" class="border p-2 rounded"></div><p class="small text-muted">ให้เพื่อนสแกน หรือส่งลิ้งค์ด้านล่าง</p><input type="text" class="form-control text-center" value="'+link+'" readonly id="copy-link" onclick="this.select()"><button class="btn btn-outline-primary btn-sm mt-2 w-100" onclick="app.copyLink()">Copy Link</button>', showConfirmButton: false, showCloseButton: true}); 
        });
    },
    copyLink: function() { var copyText = document.getElementById("copy-link"); copyText.select(); document.execCommand("copy"); var btn = document.querySelector('button[onclick="app.copyLink()"]'); if(btn) { btn.innerText = "Copied!"; setTimeout(function(){ btn.innerText="Copy Link" }, 2000); } },
    editTripName: function() { var self = this; Swal.fire({title: 'เปลี่ยนชื่อทริป', input: 'text', inputValue: document.getElementById('currentTripName').innerText, showCancelButton: true, confirmButtonText: 'บันทึก'}).then(function(r){ if(r.isConfirmed && r.value) { apiCall('updateTripSettings', {tripId: self.currentTripId, action: 'rename', value: r.value}).then(function(){ document.getElementById('currentTripName').innerText = r.value; Swal.fire('Saved','','success'); }); } }); },
    editTripBudget: function() { var self = this; Swal.fire({title: 'กำลังโหลดข้อมูล...', allowOutsideClick: false, didOpen: function() { Swal.showLoading() }}); apiCall('getTripSummary', {tripId: self.currentTripId}).then(function(sum){ Swal.close(); var currentVal = (sum && sum.budget) ? sum.budget : ""; Swal.fire({title: 'ตั้งงบประมาณ', input: 'number', inputValue: currentVal, inputPlaceholder: 'ใส่ 0 หากไม่จำกัด', showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก'}).then(function(r){ if(r.isConfirmed) { var newVal = r.value; if(newVal === "") newVal = 0; apiCall('updateTripSettings', {tripId: self.currentTripId, action: 'budget', value: newVal}).then(function(){ Swal.fire('Saved', 'อัปเดตงบประมาณแล้ว', 'success'); }); } }); }); },
    deleteTripConfirm: function() { var self = this; Swal.fire({title: 'ยืนยันลบทริป?', text: 'สมาชิกทุกคนจะมองไม่เห็นทริปนี้อีก', icon: 'warning', showCancelButton: true, confirmButtonColor: '#dc3545', confirmButtonText: 'ยืนยันลบ'}).then(function(d){ if(d.isConfirmed){ apiCall('updateTripSettings', {tripId: self.currentTripId, action: 'delete', value: ''}).then(function(){ self.showTripList(); Swal.fire('ลบแล้ว','','success'); }); } }); },
    
    loadTimeline: function() {
       var c = document.getElementById('timelineContainer');
       c.innerHTML = '<div class="text-center mt-5"><div class="spinner-border text-secondary"></div><div class="mt-2 small text-muted">กำลังโหลด...</div></div>';
       var colors = ['#FF6B6B', '#4ECDC4', '#FFD93D', '#6C5CE7', '#FF9F43'];
       var self = this;
       apiCall('getTripDetails', {tripId: this.currentTripId}).then(function(events){
          self.allEvents = events || [];
          if(!events || events.length===0){ c.innerHTML='<div class="text-center mt-5 text-muted p-5"><i class="fas fa-camera fa-3x mb-3 text-light"></i><p>ยังไม่มีบันทึก<br>กดปุ่มกล้องเพื่อเริ่มบันทึกเลย!</p></div>'; return; }
          var h = '<div class="info-timeline-line"></div>';
          events.forEach(function(e, index){
             var color = colors[index % colors.length];
             var imgHtml = (e.image && e.image !== '-') ? '<div class="info-img-box"><img src="'+e.image+'" class="info-img" onclick="app.viewImage(\''+e.image+'\')"></div>' : '';
             var costHtml = (e.cost > 0) ? '<div class="mt-2 small text-muted"><i class="fas fa-tag text-warning"></i> ฿'+Number(e.cost).toLocaleString()+' ('+e.category+')</div>' : '';
             h += '<div class="info-item"><div class="info-time-badge">'+e.time+'</div><div class="info-dot" style="border-color:'+color+'"></div><div class="info-card" style="border-left-color:'+color+'"><div class="fw-bold text-dark">'+e.activity+'</div>'+costHtml+imgHtml+'</div></div>';
          });
          c.innerHTML = h;
       });
    },

    openGallery: function() { 
        this.switchView('viewGallery'); 
        var g = document.getElementById('galleryGrid'); 
        this.galleryImages = this.allEvents.filter(function(e){ return e.image && e.image !== '-' }).map(function(e){ return e.image; });
        if(this.galleryImages.length === 0) { g.innerHTML = '<p class="text-center mt-5 w-100">ไม่มีรูปภาพ</p>'; return; } 
        var h = ''; var self = this;
        this.galleryImages.forEach(function(src, idx){ h += '<div class="gallery-item"><img src="'+src+'" class="gallery-img"><button class="btn-gallery-zoom" onclick="app.openImageViewer('+idx+')"><i class="fas fa-search-plus"></i></button></div>'; }); 
        g.innerHTML = h; 
    },
    closeGallery: function() { this.switchView('viewTimeline'); },
    openImageViewer: function(index) { if(this.galleryImages.length === 0) return; this.currentImageIndex = index; var viewer = document.getElementById('imageViewer'); viewer.classList.remove('hidden'); this.updateViewerImage(); },
    closeImageViewer: function() { document.getElementById('imageViewer').classList.add('hidden'); },
    updateViewerImage: function() { var imgEl = document.getElementById('viewerImage'); var counterEl = document.getElementById('viewerCounter'); imgEl.src = this.galleryImages[this.currentImageIndex]; counterEl.innerText = (this.currentImageIndex + 1) + ' / ' + this.galleryImages.length; },
    nextImage: function() { if(this.currentImageIndex < this.galleryImages.length - 1) { this.currentImageIndex++; this.updateViewerImage(); } },
    prevImage: function() { if(this.currentImageIndex > 0) { this.currentImageIndex--; this.updateViewerImage(); } },
    viewImage: function(url) { this.galleryImages = [url]; this.openImageViewer(0); },

    openDashboard: function() {
      Swal.fire({title:'สรุปผล...', didOpen:function(){Swal.showLoading()}});
      var self = this;
      apiCall('getTripSummary', {tripId: this.currentTripId}).then(function(sum){
         Swal.close();
         if(!sum) sum = { total:0, budget:0, byCategory:{}, byMethod:{}, byPayer:{}, clearing:[], average:0, expenseList:[], duration:"-", eventCount:0, startTime:null, endTime:null };
         self.switchView('viewDashboard');
         var dashContainer = document.querySelector('#viewDashboard .p-3');
         var existingBudget = document.getElementById('budget-wrapper'); if(existingBudget) existingBudget.remove();
         var total = sum.total || 0; var budget = sum.budget || 0; var remaining = budget - total; var percent = budget > 0 ? (total / budget) * 100 : 0; if(percent > 100) percent = 100;
         var barColor = ''; if(percent > 90) barColor = 'danger'; else if(percent > 70) barColor = 'warning';
         var budgetHtml = '';
         if(budget > 0) { budgetHtml = '<div class="budget-container"><div class="budget-info"><span>ใช้ไป: <b>฿'+total.toLocaleString()+'</b></span><span>งบ: <b>฿'+budget.toLocaleString()+'</b></span></div><div class="progress-bg"><div class="progress-fill '+barColor+'" style="width:'+percent+'%"></div></div><div class="text-end mt-1 small '+(remaining<0?'text-danger':'text-success')+'">'+(remaining<0 ? 'เกินงบ: ' : 'คงเหลือ: ') + '<b>฿'+Math.abs(remaining).toLocaleString()+'</b></div></div>'; } 
         else { budgetHtml = '<div class="alert alert-light border text-center small text-muted mb-3" style="border-radius:12px;">ไม่ได้ตั้งงบประมาณไว้</div>'; }
         var budgetWrapper = document.createElement('div'); budgetWrapper.id = 'budget-wrapper'; budgetWrapper.innerHTML = budgetHtml;
         dashContainer.insertBefore(budgetWrapper, dashContainer.firstChild);

         var existingClearing = document.getElementById('clearing-wrapper'); if(existingClearing) existingClearing.remove();
         if(sum.clearing && sum.clearing.length > 0) {
             var clearHtml = '<div class="card border-0 shadow-sm mb-3 p-3" style="border-radius: 12px;"><h6 class="fw-bold mb-3" style="color:var(--text-main);"><i class="fas fa-calculator text-primary"></i> หารค่าใช้จ่าย</h6><div class="d-flex justify-content-between mb-3 pb-2 border-bottom"><span class="text-muted small">สมาชิก '+sum.clearing.length+' คน</span><span class="text-dark small fw-bold">เฉลี่ยคนละ ฿'+Math.round(sum.average).toLocaleString()+'</span></div>';
             sum.clearing.forEach(function(c){
                 var statusHtml = ''; if(c.balance < -1) { statusHtml = '<span class="text-danger fw-bold small">จ่ายเพิ่ม ฿'+Math.round(Math.abs(c.balance)).toLocaleString()+'</span>'; } else if (c.balance > 1) { statusHtml = '<span class="text-success fw-bold small">รับคืน ฿'+Math.round(Math.abs(c.balance)).toLocaleString()+'</span>'; } else { statusHtml = '<span class="text-muted small">ครบถ้วน</span>'; }
                 var userImg = c.image || "https://cdn-icons-png.flaticon.com/512/149/149071.png";
                 clearHtml += '<div class="d-flex align-items-center mb-2"><img src="'+userImg+'" class="rounded-circle me-2 border" width="35" height="35" style="object-fit:cover;"><div class="flex-grow-1 small">'+c.name+' <div class="text-muted" style="font-size:10px;">จ่ายจริง '+Math.round(c.paid).toLocaleString()+'</div></div><div>'+statusHtml+'</div></div>';
             });
             clearHtml += '</div>';
             var clearWrapper = document.createElement('div'); clearWrapper.id = 'clearing-wrapper'; clearWrapper.innerHTML = clearHtml;
             if(budgetWrapper.nextSibling) { dashContainer.insertBefore(clearWrapper, budgetWrapper.nextSibling); } else { dashContainer.appendChild(clearWrapper); }
         }

         document.getElementById('dash-total').innerText = '฿' + total.toLocaleString();
         document.getElementById('dash-events').innerText = sum.eventCount;
         var formatDate = function(dateStr) { if(!dateStr)return "-"; try{ var d=new Date(dateStr); if(isNaN(d.getTime()))return "-"; return d.toLocaleString('th-TH',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}); }catch(e){return "-";} };
         document.getElementById('dash-start-time').innerText = formatDate(sum.startTime);
         document.getElementById('dash-end-time').innerText = formatDate(sum.endTime);
         document.getElementById('dash-duration').innerText = sum.duration || "เพิ่งเริ่มเดินทาง";
         
         var endTripBtn = document.getElementById('btn-end-trip-container'); 
         var msgEnded = document.getElementById('msg-trip-ended');
         msgEnded.innerHTML = ''; 

         if (!self.currentIsOwner) { 
             endTripBtn.classList.add('hidden'); 
             if (self.currentTripStatus === 'Completed') {
                 msgEnded.innerHTML = '<span class="badge bg-success p-2 px-3 rounded-pill">ทริปจบสมบูรณ์</span>';
                 msgEnded.classList.remove('hidden');
             }
         } else { 
             if (self.currentTripStatus !== 'Completed' && self.currentTripStatus !== 'Closing') { 
                 endTripBtn.classList.remove('hidden'); 
                 msgEnded.classList.add('hidden');
             } else { 
                 endTripBtn.classList.add('hidden'); 
                 var html = '<div class="d-flex flex-column align-items-center gap-2">';
                 html += '<span class="badge bg-success p-2 px-3 rounded-pill mb-2"><i class="fas fa-check-circle"></i> ทริปจบสมบูรณ์</span>';
                 html += '<button class="btn btn-sm btn-outline-primary rounded-pill px-4" onclick="app.resendEmailConfirm()"><i class="fas fa-envelope"></i> ส่งอีเมลสรุปอีกครั้ง</button>';
                 html += '<small class="text-muted" style="font-size:10px;">(กดส่งให้สมาชิกทุกคนทางอีเมล)</small>';
                 html += '</div>';
                 msgEnded.innerHTML = html;
                 msgEnded.classList.remove('hidden');
             } 
         }

         self.renderChart('chartCategory', 'doughnut', sum.byCategory, 'หมวดหมู่');
         self.renderChart('chartMethod', 'pie', sum.byMethod, 'วิธีจ่าย');
         self.renderChart('chartPayer', 'bar', sum.byPayer, 'คนจ่าย');
         self.switchTab('cat');
         var tb = document.getElementById('expense-table-body');
         if(sum.expenseList && sum.expenseList.length > 0) {
            var html = '';
            sum.expenseList.forEach(function(i){ var mIcon = i.method==='เงินสด' ? '💵' : i.method==='โอน/QR' ? '📲' : '💳'; html += '<tr><td><div class="fw-bold text-dark">'+i.activity+'</div><small class="text-muted">'+i.category+' • '+i.time+'</small></td><td><div style="font-size:12px;">'+i.payer+'</div><small>'+mIcon+'</small></td><td class="text-end fw-bold text-danger">'+i.cost.toLocaleString()+'</td></tr>'; });
            tb.innerHTML = html;
         } else { tb.innerHTML = '<tr><td colspan="4" class="text-center py-4 text-muted">ยังไม่มีรายการใช้จ่าย</td></tr>'; }
      });
    },
    closeDashboard: function() { this.switchView('viewTimeline'); },
    switchTab: function(tabName) { ['cat', 'method', 'payer'].forEach(function(t){ var btn = document.getElementById('btn-tab-' + t); var chartId = 'chart' + (t==='cat'?'Category':(t==='method'?'Method':'Payer')); if (t === tabName) { btn.classList.remove('text-muted'); btn.classList.add('btn-light','shadow-sm','fw-bold'); document.getElementById(chartId).style.display = 'block'; } else { btn.classList.remove('btn-light','shadow-sm','fw-bold'); btn.classList.add('text-muted'); document.getElementById(chartId).style.display = 'none'; } }); },
    renderChart: function(id, type, dataObj, label) { var ctx = document.getElementById(id).getContext('2d'); if(this.charts[id]) this.charts[id].destroy(); var labels = Object.keys(dataObj||{}); var data = Object.values(dataObj||{}); if(labels.length===0){labels=['ไม่มีข้อมูล']; data=[1];} this.charts[id] = new Chart(ctx, { type: type, data: { labels: labels, datasets: [{ label: label, data: data, backgroundColor: ['#FF6B6B','#4ECDC4','#556270','#FFCC5C','#FF9F1C','#C7F464'], borderWidth: 2, borderColor: '#fff' }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' }, datalabels: { color: '#fff', font: { weight: 'bold', size: 12 }, formatter: function(v, ctx){ if(labels[0]==='ไม่มีข้อมูล') return ''; var sum = ctx.chart.data.datasets[0].data.reduce(function(a,b){return a+b},0); return (v*100/sum).toFixed(1)+"%"; }} } } }); },
    
    popupAddEvent: function() {
       var currentTime = new Date().toTimeString().substr(0,5);
       var htmlContent = '<div class="text-start"><label class="small fw-bold">1. เวลา/กิจกรรม</label><div class="input-group mb-2"><input type="time" id="s-time" class="form-control" value="' + currentTime + '"><input type="text" id="s-act" class="form-control w-50" placeholder="ทำอะไร?"></div><label class="small fw-bold">2. การเงิน</label><div class="bg-light p-2 rounded border mb-2"><input type="number" id="s-cost" class="form-control mb-2" placeholder="บาท"><div class="row g-2"><div class="col-6"><select id="s-cat" class="form-select form-select-sm"><option>อาหาร</option><option>เดินทาง</option><option>ที่พัก</option><option>ช้อปปิ้ง</option><option>ค่าเข้าชม</option><option>อื่นๆ</option></select></div><div class="col-6"><select id="s-method" class="form-select form-select-sm"><option>เงินสด</option><option>โอน/QR</option><option>บัตรเครดิต</option></select></div><div class="col-12"><input class="form-control form-control-sm bg-light" value="' + (this.user ? this.user.name : '') + '" readonly><input type="hidden" id="s-payer-phone" value="' + (this.user ? this.user.phone : '') + '"></div></div></div><label class="small fw-bold">3. รูป/GPS</label><button type="button" class="btn btn-outline-secondary btn-sm w-100 mb-2" onclick="app.getGPS(this)">GPS</button><input type="hidden" id="s-map"><div class="mb-2 text-center"><input type="file" id="evt-file-input" class="hidden" accept="image/*" onchange="app.handleEventFile(this)"><button type="button" class="btn btn-light border w-100 text-muted" onclick="document.getElementById(\'evt-file-input\').click()">+ เลือกรูปภาพ</button><img id="evt-img-preview" class="mt-2 w-100 rounded hidden" style="max-height:200px; object-fit:contain; border:1px solid #ddd;"></div></div>';
       this.tempEventImg = null; var self = this;
       Swal.fire({ title: 'บันทึกกิจกรรม', html: htmlContent, showCancelButton: true, confirmButtonText: 'บันทึก', preConfirm: function() { return { tripId: self.currentTripId, time: document.getElementById('s-time').value, activity: document.getElementById('s-act').value, cost: document.getElementById('s-cost').value, category: document.getElementById('s-cat').value, method: document.getElementById('s-method').value, payer: document.getElementById('s-payer-phone').value, mapLink: document.getElementById('s-map').value, imageBase64: self.tempEventImg ? self.tempEventImg.base64 : null, mimeType: self.tempEventImg ? self.tempEventImg.type : null }; } }).then(function(r){ if(r.isConfirmed){ if(!r.value.activity) return Swal.fire('แจ้งเตือน','กรุณาระบุกิจกรรม','warning'); Swal.fire({title:'กำลังบันทึก...',didOpen:function(){Swal.showLoading()}}); apiCall('saveTripEvent', r.value).then(function(s){ if(s==='success'){ Swal.close(); self.loadTimeline(); } else if(s==='TripCompleted'){ Swal.fire('จบแล้ว','ทริปนี้จบแล้ว ไม่สามารถแก้ไขได้','error'); } else { Swal.fire('Error',s,'error'); } }); } });
    },
    handleEventFile: function(input) { if(input.files && input.files[0]) { this.openCropper(input.files[0], NaN, function(result){ var imgPreview = document.getElementById('evt-img-preview'); imgPreview.src = result.url; imgPreview.classList.remove('hidden'); app.tempEventImg = result; }); } },
    popupBatchUpload: function() { var htmlContent = '<div class="text-center"><i class="fas fa-images fa-3x text-warning mb-3"></i><p class="small text-muted">เลือกหลายรูป (Max 20)</p><input type="file" id="batch-files" class="form-control" multiple accept="image/*"></div>'; var self = this; Swal.fire({ title: 'อัพรูปบรรยากาศ', html: htmlContent, showCancelButton: true, confirmButtonText: 'อัพโหลด', preConfirm: async function() { var files = document.getElementById('batch-files').files; if(files.length===0 || files.length>20) return Swal.showValidationMessage('เลือก 1-20 รูป'); var imgs = []; for(var i=0; i<files.length; i++) { try{ imgs.push(await self.resizeImage(files[i])); } catch(e){} } return imgs; } }).then(function(r){ if(r.isConfirmed && r.value.length>0) { Swal.fire({title:'Uploading '+r.value.length+'...', didOpen:function(){Swal.showLoading()}}); apiCall('saveBatchImages', {tripId: self.currentTripId, images: r.value}).then(function(res){ if(res==='success') { Swal.close(); self.loadTimeline(); Swal.fire('เรียบร้อย','','success'); } else if(res==='TripCompleted') Swal.fire('จบแล้ว','แก้ไขไม่ได้','error'); else Swal.fire('Error',res,'error'); }); } }); },
    openCropper: function(file, aspectRatio, callback) { var self = this; if(!file) return; var reader = new FileReader(); reader.onload = function(e) { var img = document.getElementById('image-to-crop'); img.src = e.target.result; document.getElementById('viewCropper').classList.remove('hidden'); self.cropCallback = callback; if(self.cropper) self.cropper.destroy(); self.cropper = new Cropper(img, { aspectRatio: aspectRatio, viewMode: 1, dragMode: 'move', autoCropArea: 0.8, restore: false, guides: true, center: true, highlight: false, cropBoxMovable: false, cropBoxResizable: false, toggleDragModeOnDblclick: false, }); }; reader.readAsDataURL(file); },
    closeCropper: function() { document.getElementById('viewCropper').classList.add('hidden'); if(this.cropper) { this.cropper.destroy(); this.cropper = null; } document.querySelectorAll('input[type="file"]').forEach(function(el){ el.value = '' }); },
    rotateImage: function(degree) { if(this.cropper) this.cropper.rotate(degree); },
    saveCroppedImage: function() { if(!this.cropper) return; var canvas = this.cropper.getCroppedCanvas({ width: 800, height: 800, fillColor: '#fff', imageSmoothingEnabled: true, imageSmoothingQuality: 'high', }); var base64Url = canvas.toDataURL('image/jpeg', 0.8); var base64Data = base64Url.split(',')[1]; var mimeType = 'image/jpeg'; if(this.cropCallback) { this.cropCallback({ base64: base64Data, type: mimeType, url: base64Url }); } this.closeCropper(); },
    getGPS: function(btn) { if(!navigator.geolocation) return; btn.innerText='...'; navigator.geolocation.getCurrentPosition(function(p){ document.getElementById('s-map').value = "https://www.google.com/maps?q=" + p.coords.latitude + "," + p.coords.longitude; btn.setAttribute('class', 'btn btn-success btn-sm w-100 mb-2'); btn.innerHTML = 'OK'; }); },
    resizeImage: function(f) { return new Promise(function(resolve, reject){ var r = new FileReader(); r.readAsDataURL(f); r.onload = function(e){ var i = new Image(); i.src = e.target.result; i.onload = function(){ var c = document.createElement('canvas'); var max = 1000; var w = i.width; var h = i.height; if(w > h) { if(w > max) { h *= max/w; w = max; } } else { if(h > max) { w *= max/h; h = max; } } c.width = w; c.height = h; c.getContext('2d').drawImage(i, 0, 0, w, h); resolve({ base64: c.toDataURL(f.type, 0.8).split(',')[1], type: f.type }); }; i.onerror = reject; }; r.onerror = reject; }); },
    openGlobalMap: function() { this.switchView('viewGlobalMap'); if(!this.mapInstance) { this.mapInstance = L.map('mapContainer').setView([13.7563, 100.5018], 5); L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(this.mapInstance); } Swal.showLoading(); var self = this; apiCall('getAllMyLocations', {phone: this.user.phone}).then(function(locs){ Swal.close(); if(locs.length > 0) { var bounds = []; locs.forEach(function(l){ L.marker([l.lat, l.lng]).addTo(self.mapInstance).bindPopup('<b>'+l.title+'</b><br><img src="'+l.image+'" width="100" referrerpolicy="no-referrer">'); bounds.push([l.lat, l.lng]); }); self.mapInstance.fitBounds(bounds); } else Swal.fire('Info','ไม่มีข้อมูล GPS','info'); }); },
    popupInvite: function(){ var self = this; Swal.fire({title:'ชวนเพื่อนด้วยเบอร์โทร',input:'tel', inputPlaceholder:'เบอร์โทรเพื่อน'}).then(function(r){ if(r.value) apiCall('inviteFriend', {tripId: self.currentTripId, phone: r.value}).then(function(m){ Swal.fire(m) }) }) },
    openProfile: function() { if (!this.user || !this.user.phone) { Swal.fire('Error', 'ไม่พบข้อมูลผู้ใช้ กรุณาล็อกอินใหม่', 'error').then(() => { app.logout(); }); return; } this.switchView('viewProfile'); Swal.showLoading(); var self = this; apiCall('getUserProfile', {phone: self.user.phone}).then(function(data){ Swal.close(); if(data) { document.getElementById('p-phone').value = data.phone; document.getElementById('p-name').value = data.name; document.getElementById('p-email').value = data.email; document.getElementById('p-new-pass').value = ""; var img = (data.image && data.image !== "") ? data.image : "https://cdn-icons-png.flaticon.com/512/149/149071.png"; document.getElementById('p-img-preview').src = img; } else { Swal.fire('ไม่พบข้อมูล', 'ไม่พบข้อมูลโปรไฟล์ในระบบ', 'error'); } }); },
    previewProfileImage: function() { var file = document.getElementById('p-file').files[0]; if(file) { this.openCropper(file, 1, function(result){ document.getElementById('p-img-preview').src = result.url; app.tempProfileImg = { base64: result.base64, type: result.type }; }); } },
    saveProfile: function() { var newName = document.getElementById('p-name').value; var newEmail = document.getElementById('p-email').value; var newPass = document.getElementById('p-new-pass').value; if(!newName) return Swal.fire('ชื่อห้ามว่าง','','warning'); Swal.fire({title:'กำลังบันทึก...', didOpen:function(){Swal.showLoading()}}); var formData = { phone: this.user.phone, name: newName, email: newEmail, newPassword: newPass, imageBase64: this.tempProfileImg ? this.tempProfileImg.base64 : null, mimeType: this.tempProfileImg ? this.tempProfileImg.type : null }; var self = this; apiCall('updateUserProfile', formData).then(function(res){ if(res.status === 'success') { self.user.name = newName; if(res.imageUrl) { self.user.image = res.imageUrl; document.getElementById('user-avatar-small').src = res.imageUrl; } localStorage.setItem('tripApp_vFinal_100', JSON.stringify(self.user)); self.tempProfileImg = null; Swal.fire({title: 'บันทึกสำเร็จ', icon: 'success', timer: 1500, showConfirmButton: false}).then(function() { self.showTripList(); }); } else { Swal.fire('Error', 'บันทึกไม่สำเร็จ: ' + (res.message || res.status), 'error'); } }); },
    openMembers: function() { this.switchView('viewMembers'); var c = document.getElementById('memberListContainer'); c.innerHTML = '<div class="text-center mt-5"><div class="spinner-border"></div></div>'; document.getElementById('btn-leave-trip').classList.add('hidden'); var self = this; apiCall('getTripMembers', {tripId: self.currentTripId}).then(function(members){ self.renderMembers(members); }); },
    closeMembers: function() { this.switchView('viewTimeline'); },
    renderMembers: function(members) {
        var html = '<ul class="list-group list-group-flush">';
        var self = this;
        members.forEach(function(m){
            var roleBadge = ''; var statusBadge = ''; var kickBtn = '';
            if (m.role === 'Owner') { roleBadge = '<span class="badge bg-primary rounded-pill ms-2">Owner</span>'; }
            if (m.status === 'Pending') { statusBadge = '<span class="badge bg-warning text-dark rounded-pill ms-2"><i class="far fa-clock"></i> รอตอบรับ</span>'; }
            if(self.currentIsOwner && m.phone !== self.user.phone) { kickBtn = '<button class="btn btn-sm btn-outline-danger ms-auto" onclick="app.kickMember(\''+m.phone+'\', \''+m.name+'\')"><i class="fas fa-times"></i></button>'; }
            var voteBadge = '';
            if(self.currentTripStatus === 'Closing' && m.status === 'Joined') {
                if(m.vote === 'Approve') voteBadge = '<span class="badge bg-success ms-auto me-2"><i class="fas fa-check"></i></span>';
                else if(m.vote === 'Reject') voteBadge = '<span class="badge bg-danger ms-auto me-2"><i class="fas fa-times"></i></span>';
                else voteBadge = '<span class="badge bg-secondary ms-auto me-2"><i class="fas fa-clock"></i></span>';
            }
            var rowStyle = (m.status === 'Pending') ? 'opacity: 0.7;' : '';
            html += '<li class="list-group-item d-flex align-items-center py-3" style="'+rowStyle+'"><img src="'+m.image+'" class="rounded-circle me-3 border" width="45" height="45" style="object-fit:cover;"><div class="flex-grow-1"><div class="fw-bold text-dark">'+m.name + roleBadge + statusBadge + '</div><small class="text-muted">'+m.phone +'</small></div>' + voteBadge + kickBtn + '</li>';
        });
        if(members.length === 0) { html = '<div class="text-center p-4 text-muted">ยังไม่มีสมาชิก</div>'; } else { html += '</ul>'; }
        document.getElementById('memberListContainer').innerHTML = html;
        if(!self.currentIsOwner) { document.getElementById('btn-leave-trip').classList.remove('hidden'); }
    },
    kickMember: function(targetPhone, targetName) { var self = this; Swal.fire({ title: 'ลบสมาชิก?', text: 'ต้องการลบ "'+targetName+'" ออกจากทริปหรือไม่', icon: 'warning', showCancelButton: true, confirmButtonColor: '#d33', confirmButtonText: 'ลบเลย' }).then(function(r){ if(r.isConfirmed) { apiCall('removeMember', {tripId: self.currentTripId, phone: targetPhone}).then(function(){ self.openMembers(); Swal.fire('เรียบร้อย', 'ลบสมาชิกแล้ว', 'success'); }); } }); },
    leaveTripConfirm: function() { var self = this; Swal.fire({ title: 'ออกจากทริป?', text: 'คุณจะไม่เห็นทริปนี้อีกต่อไป', icon: 'warning', showCancelButton: true, confirmButtonColor: '#d33', confirmButtonText: 'ออก (Leave)' }).then(function(r){ if(r.isConfirmed) { apiCall('leaveTrip', {tripId: self.currentTripId, phone: self.user.phone}).then(function(res){ if(res === 'Success') { Swal.fire('สำเร็จ', 'คุณออกจากทริปแล้ว', 'success').then(function(){ self.showTripList(); }); } else { Swal.fire('Error', 'ไม่สามารถออกจากทริปได้', 'error'); } }); } }); },
    submitVote: function(decision) { Swal.fire({title:'ยืนยัน?', text: decision==='Approve'?'ยอมรับให้จบทริป':'คัดค้าน (ทริปจะเปิดต่อ)', icon:'question', showCancelButton:true}).then(function(r){ if(r.isConfirmed) { apiCall('voteTrip', {tripId: app.currentTripId, phone: app.user.phone, decision: decision}).then(function(res){ if(res === 'Completed') { Swal.fire('สำเร็จ', 'ทุกคนยอมรับแล้ว ทริปจบสมบูรณ์', 'success').then(function(){ app.showTripList(); }); } else if(res === 'Rejected') { Swal.fire('ยกเลิก', 'มีการคัดค้าน ทริปเปิดใช้งานต่อ', 'info').then(function(){ app.showTripList(); }); } else { Swal.fire('บันทึก', 'รอเพื่อนคนอื่นโหวตต่อ...', 'success'); document.getElementById('vote-bar').innerHTML = '<p class="m-0 text-success"><i class="fas fa-check"></i> คุณโหวตแล้ว รอเพื่อนคนอื่น...</p>'; } }); } }); },
    finishTripConfirm: function() { var self = this; Swal.fire({ title: 'ขอจบทริป?', text: 'ระบบจะอนุมัติส่วนของคุณทันที และส่งคำขอให้สมาชิกคนอื่นกดยอมรับ', icon: 'warning', showCancelButton: true, confirmButtonText: 'ส่งคำขอ', confirmButtonColor: '#0095f6' }).then(function(r){ if(r.isConfirmed) { apiCall('requestCloseTrip', {tripId: self.currentTripId}).then(function(res){ if(res === 'Completed') { Swal.fire('สำเร็จ', 'ทริปจบสมบูรณ์แล้ว', 'success').then(function(){ self.closeDashboard(); self.showTripList(); }); } else { Swal.fire('ส่งคำขอแล้ว', 'ระบบบันทึกการยอมรับของคุณแล้ว รอสมาชิกคนอื่นตอบรับ', 'success').then(function(){ self.closeDashboard(); self.showTripList(); }); } }); } }); },
    resendEmailConfirm: function() { var self = this; Swal.fire({ title: 'ส่งอีเมลสรุปซ้ำ?', text: 'ระบบจะส่งอีเมลสรุปทริปให้สมาชิกทุกคนอีกครั้ง', icon: 'question', showCancelButton: true, confirmButtonText: 'ส่งเลย', confirmButtonColor: '#0095f6' }).then(function(r) { if (r.isConfirmed) { Swal.fire({title:'กำลังส่งอีเมล...', didOpen:()=>{Swal.showLoading()}}); apiCall('resendTripSummary', {tripId: self.currentTripId}).then(function(res) { if (res === 'Success') { Swal.fire('เรียบร้อย', 'ส่งอีเมลสรุปทริปให้ทุกคนแล้ว', 'success'); } else { Swal.fire('ผิดพลาด', 'ไม่สามารถส่งอีเมลได้: ' + res, 'error'); } }); } }); },
    toggleProfileMenu: function() { var menu = document.getElementById('profileDropdown'); if(menu.classList.contains('hidden')) { menu.classList.remove('hidden'); setTimeout(function(){ document.addEventListener('click', app.closeProfileMenuOutside); }, 0); } else { menu.classList.add('hidden'); document.removeEventListener('click', app.closeProfileMenuOutside); } },
    closeProfileMenuOutside: function(e) { var menu = document.getElementById('profileDropdown'); var avatar = document.getElementById('user-avatar-small'); if (!menu.contains(e.target) && e.target !== avatar) { menu.classList.add('hidden'); document.removeEventListener('click', app.closeProfileMenuOutside); } },
    popupMonthlyReport: function() { document.getElementById('profileDropdown').classList.add('hidden'); var d = new Date(); var currentMonth = d.getMonth() + 1; var currentYear = d.getFullYear(); var options = ''; var months = ["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"]; for(var i=1; i<=12; i++) { var sel = (i === currentMonth) ? 'selected' : ''; options += '<option value="'+i+'" '+sel+'>'+months[i-1]+'</option>'; } var html = '<div class="text-start"><label class="small fw-bold">เลือกเดือน</label><select id="rep-month" class="form-select mb-2">'+options+'</select><label class="small fw-bold">เลือกปี (ค.ศ.)</label><input id="rep-year" type="number" class="form-control" value="'+currentYear+'"></div>'; var self = this; Swal.fire({ title: 'รายงานสรุปยอด', html: html, showCancelButton: true, confirmButtonText: 'ออกรายงาน (PDF)', preConfirm: () => { return { month: document.getElementById('rep-month').value, year: document.getElementById('rep-year').value }; } }).then(function(r){ if(r.value) { self.generateReport(r.value.month, r.value.year); } }); },
    generateReport: function(month, year) { Swal.fire({title:'กำลังดึงข้อมูล...', didOpen:function(){Swal.showLoading()}}); var self = this; apiCall('getMonthlyReportData', {phone: this.user.phone, month: month, year: year}).then(function(data){ Swal.close(); if(data.list.length === 0) { Swal.fire('ไม่พบข้อมูล', 'ไม่มีรายการค่าใช้จ่ายในเดือนนี้', 'info'); return; } self.printReportView(data); }); },
    printReportView: function(data) { var win = window.open('', '_blank'); var monthNames = ["","มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"]; var mName = monthNames[parseInt(data.month)]; var rows = ''; var payerSummary = {}; data.list.forEach(function(item, index){ var payer = item.payer || "ไม่ระบุ"; if(!payerSummary[payer]) payerSummary[payer] = 0; payerSummary[payer] += item.cost; rows += '<tr><td>'+(index+1)+'</td><td>'+item.date+'</td><td>'+item.tripName+'</td><td>'+item.activity+' ('+item.category+')</td><td style="font-weight:600; color:#555;">'+payer+'</td><td style="text-align:right;">'+item.cost.toLocaleString()+'</td></tr>'; }); var summaryRows = ''; for (var p in payerSummary) { summaryRows += '<tr><td style="padding:8px; border-bottom:1px solid #eee;">'+p+'</td><td style="padding:8px; border-bottom:1px solid #eee; text-align:right; font-weight:bold;">฿'+payerSummary[p].toLocaleString()+'</td></tr>'; } var logoUrl = "https://i.postimg.cc/DmkR5WDY/Chat-GPT-Trip-Journal-Logo.png"; var htmlContent = '<html><head><title>รายงานค่าใช้จ่าย '+mName+' '+data.year+'</title><link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@300;400;600;700&display=swap" rel="stylesheet"><style>body{font-family:"Sarabun",sans-serif;padding:40px;color:#333}h1{color:#4361ee;margin-bottom:5px;margin-top:0;font-size:24px}h3{margin-top:30px;margin-bottom:10px;font-size:18px;color:#4361ee;border-left:4px solid #4361ee;padding-left:10px}table{width:100%;border-collapse:collapse;margin-top:10px;font-size:13px}th{background:#f8f9fa;text-align:left;padding:10px;border-bottom:2px solid #ddd;font-weight:600;color:#555}td{padding:10px;border-bottom:1px solid #eee;vertical-align:top}.total-box{margin-top:30px;text-align:right;font-size:20px;font-weight:bold;background:#f8f9fa;padding:15px;border-radius:8px}.print-btn{padding:10px 20px;background:#4361ee;color:white;border:none;border-radius:5px;cursor:pointer;float:right}.header-container{display:flex;justify-content:space-between;align-items:start;margin-bottom:30px;border-bottom:1px solid #eee;padding-bottom:20px}.logo-img{height:50px;width:auto;margin-bottom:10px}.summary-container{width:50%;margin-top:20px}@media print{.no-print{display:none}body{padding:0}}</style></head><body><div class="header-container"><div><img src="'+logoUrl+'" class="logo-img" alt="Logo"><h1>รายงานสรุปค่าใช้จ่าย</h1><p style="margin:0;color:#555">ประจำเดือน: <b>'+mName+' '+data.year+'</b></p><p style="margin:5px 0 0;color:#888;font-size:12px">ผู้ออกรายงาน: '+this.user.name+'</p></div><button class="print-btn no-print" onclick="window.print()">🖨️ Save as PDF</button></div><h3>1. รายการใช้จ่ายละเอียด (Transactions)</h3><table><thead><tr><th width="5%">#</th><th width="15%">วัน/เวลา</th><th width="20%">ทริป</th><th width="30%">รายการ</th><th width="15%">คนจ่าย</th><th width="15%" style="text-align:right">จำนวนเงิน</th></tr></thead><tbody>'+rows+'</tbody></table><h3>2. สรุปยอดตามคนจ่าย (Payer Summary)</h3><div class="summary-container"><table style="border:1px solid #eee"><thead><tr><th style="background:#fff">ชื่อผู้จ่าย</th><th style="background:#fff;text-align:right">ยอดรวมที่จ่ายไป</th></tr></thead><tbody>'+summaryRows+'</tbody></table></div><div class="total-box">ยอดรวมทั้งสิ้น: <span style="color:#4361ee">฿'+data.total.toLocaleString()+'</span></div><script>setTimeout(function(){window.print()},1000)<\/script></body></html>'; win.document.write(htmlContent); win.document.close(); }
};