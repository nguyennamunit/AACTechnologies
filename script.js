// ======================== LUCKY DRAW SYSTEM - SECURITY 2.0 ========================
// Bảo mật 2 lớp: Reset phiên hiển thị & Xóa lịch sử gốc riêng biệt
// =================================================================================

// --- CẤU HÌNH HỆ THỐNG ---
const CONFIG = {
    SPIN_TIME: 30000,
    SCROLL_SPEED: 1500,
    MAX_VISUAL_TAGS: 200,
    GRID_COLS: 8,
    // Key 1: Lưu phiên làm việc hiện tại (Có thể reset thoải mái)
    STORAGE_KEY: 'luckyDrawData_AAC_SESSION_2026', 
    // Key 2: Lưu lịch sử vĩnh viễn (Chỉ xóa khi vào sâu trong menu)
    HISTORY_KEY: 'luckyDrawData_AAC_PERMANENT_LOG_2026' 
};

// --- BIẾN TOÀN CỤC ---
let participants = [];      // Danh sách người chơi hiện tại (bị trừ dần khi trúng)
let allParticipants = [];   // Tổng danh sách nhân viên gốc (để reset)
let winners = [];           // Danh sách thắng CỦA PHIÊN NÀY (hiển thị sidebar)
let lastSpinResults = [];   // Kết quả lượt quay vừa xong
let currentPrizeConfig = null;
let isSpinning = false;
let rollInterval = null;
let hasSessionData = false;

// --- ÂM THANH ---
const spinSound = new Audio('./nhac.mp3'); 
spinSound.loop = true;
const resultSound = new Audio('./nhac2.mp3');
resultSound.loop = true;

// --- VISUAL VARIABLES ---
let tags = [];
let sphereRadius = 280;
let rotationSpeed = 0.002;
let angleX = 0;
let angleY = 0;
let animationFrameId = null;

// --- DOM ELEMENTS ---
const dom = {
    btnSpin: document.getElementById('btnSpinMain'),
    btnLucky: document.getElementById('btnLucky'),
    toggleLucky: document.getElementById('toggleLucky'),
    modal: document.getElementById('resultModal'),
    modalTitle: document.getElementById('modalPrizeName'),
    rollingGrid: document.getElementById('rollingGrid'),
    btnCloseModal: document.getElementById('btnCloseModal'),
    sidebarList: document.getElementById('winnersList'),
    btnExport: document.getElementById('btnExport'),
    tagCloud: document.getElementById('tagCloud')
};

// ======================== KHỞI TẠO HỆ THỐNG ========================
window.addEventListener('DOMContentLoaded', async () => {
    console.log('🔧 Đang khởi tạo hệ thống...');
    await handleSessionData(); // Chỉ load dữ liệu phiên
    await loadData();
    animate();
    setupBeforeUnload();
    console.log('✅ Hệ thống đã sẵn sàng!');
});

// ======================== XỬ LÝ DỮ LIỆU PHIÊN (Key 1) ========================
async function handleSessionData() {
    const savedData = localStorage.getItem(CONFIG.STORAGE_KEY);
    
    if (savedData) {
        try {
            const data = JSON.parse(savedData);
            // Kiểm tra thời gian để cảnh báo nếu phiên quá cũ (> 24h)
            const now = new Date();
            const savedTime = new Date(data.timestamp);
            const hoursDiff = (now - savedTime) / (1000 * 60 * 60);
            
            if (hoursDiff > 24) {
                // Tự động reset phiên nếu quá cũ, nhưng KHÔNG xóa lịch sử gốc
                console.log('🗑️ Phiên cũ > 24h, tự động làm mới...');
                localStorage.removeItem(CONFIG.STORAGE_KEY);
                hasSessionData = false;
                return;
            }
            
            // Hỏi người dùng có muốn phục hồi phiên cũ không
            const userChoice = confirm(
                `🕐 KHÔI PHỤC PHIÊN LÀM VIỆC?\n\n` +
                `Hệ thống phát hiện phiên quay lúc: ${savedTime.toLocaleTimeString()}\n` +
                `• Đã quay: ${data.winners.length} giải\n\n` +
                `OK: Tiếp tục quay tiếp\n` +
                `Cancel: Làm mới màn hình (Lịch sử gốc vẫn được giữ)`
            );
            
            if (userChoice) {
                hasSessionData = true;
                winners = data.winners || [];
                participants = data.participants || [];
                currentPrizeConfig = data.prizeConfig || null;
                lastSpinResults = data.lastResults || [];
                updateSidebar();
                if (dom.btnExport) dom.btnExport.disabled = false;
            } else {
                localStorage.removeItem(CONFIG.STORAGE_KEY);
                hasSessionData = false;
            }
        } catch (error) {
            console.error('❌ Lỗi session:', error);
            localStorage.removeItem(CONFIG.STORAGE_KEY);
            hasSessionData = false;
        }
    }
}

// ======================== TẢI DỮ LIỆU TỪ FILE ========================
async function loadData() {
    // 1. Config
    try {
        const res = await fetch('./config.json');
        if (res.ok) {
            const data = await res.json();
            currentPrizeConfig = data[0];
            updateStatus('st-config', '✅ Đã tải config', 'success');
        }
    } catch (error) { console.error(error); updateStatus('st-config', '❌ Lỗi config', 'error'); }
    
    // 2. Nhân sự
    try {
        const data = await fetchExcelFile('./nhansu.xlsx');
        const rawList = data.slice(1)
            .filter(r => r[2] && String(r[2]).toLowerCase().trim() === "tham gia")
            .map(r => ({ id: String(r[0]).trim(), name: String(r[1]).trim() }));
        
        allParticipants = [...rawList];
        
        // Nếu là phiên mới, load full nhân sự vào participants
        if (!hasSessionData) {
            participants = [...rawList];
        }
        
        updateStatus('st-users', `✅ ${allParticipants.length} nhân viên`, 'success');
        initVisuals();
        checkSystemReady();
    } catch (error) { console.error(error); updateStatus('st-users', '❌ Lỗi Excel', 'error'); }
}

// ======================== LƯU TRỮ (QUAN TRỌNG: LƯU 2 NƠI) ========================
function saveData() {
    const now = new Date();
    
    // 1. Lưu Phiên (Session) -> Để hiển thị và phục hồi khi F5
    const sessionData = {
        winners: winners,
        participants: participants,
        prizeConfig: currentPrizeConfig,
        lastResults: lastSpinResults,
        timestamp: now.toISOString()
    };
    localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(sessionData));
}

function appendToPermanentHistory(newWinners) {
    // 2. Lưu Lịch Sử Gốc (Permanent History) -> Chỉ lưu thêm, không bao giờ ghi đè bằng danh sách rỗng
    let currentHistory = [];
    const historyJson = localStorage.getItem(CONFIG.HISTORY_KEY);
    if (historyJson) {
        try { currentHistory = JSON.parse(historyJson); } catch(e) {}
    }
    
    // Nối thêm người thắng mới vào lịch sử gốc
    currentHistory = currentHistory.concat(newWinners);
    localStorage.setItem(CONFIG.HISTORY_KEY, JSON.stringify(currentHistory));
}

// ======================== LOGIC QUAY THƯỞNG ========================
function spin() {
    if (isSpinning) { alert("Đang quay!"); return; }
    if (participants.length === 0) { alert("Hết người chơi!"); return; }
    if (!currentPrizeConfig || currentPrizeConfig.quantity <= 0) { alert("Hết giải!"); return; }
    
    isSpinning = true;
    rotationSpeed = 0.08;
    setButtonsState(true);
    playSpinSound();
    
    setTimeout(() => {
        let shuffled = shuffle([...participants]);
        let count = Math.min(currentPrizeConfig.quantity, shuffled.length);
        
        if (count === 0) {
            alert("Lỗi số lượng!"); isSpinning=false; setButtonsState(false); return;
        }
        
        // Chọn người thắng
        let batchWinners = shuffled.slice(0, count).map(w => ({
            ...w,
            prizeName: currentPrizeConfig.name,
            timestamp: new Date().toLocaleTimeString(),
            date: new Date().toLocaleDateString()
        }));
        
        // Cập nhật mảng
        const ids = new Set(batchWinners.map(w => w.id));
        participants = participants.filter(p => !ids.has(p.id));
        currentPrizeConfig.quantity -= count;
        
        // Thêm vào danh sách hiển thị phiên nay
        winners = winners.concat(batchWinners);
        lastSpinResults = batchWinners;
        
        // ==> LƯU DỮ LIỆU
        saveData(); // Lưu session
        appendToPermanentHistory(batchWinners); // Lưu lịch sử gốc
        
        updateSidebar();
        
        setTimeout(() => {
            isSpinning = false;
            rotationSpeed = 0.002;
            stopSpinSound();
            startRollingEffect(batchWinners, currentPrizeConfig.name);
            if (dom.btnExport) dom.btnExport.disabled = false;
        }, CONFIG.SPIN_TIME);
        
    }, 50);
}

function spinLucky() {
    if (isSpinning) return;
    isSpinning = true;
    rotationSpeed = 0.15;
    setButtonsState(true);
    playSpinSound();
    
    setTimeout(() => {
        let luckyList = [...allParticipants];
        const luckyPerson = { 
            ...luckyList[Math.floor(Math.random() * luckyList.length)], 
            prizeName: "LỘC BẤT NGỜ",
            timestamp: new Date().toLocaleTimeString(),
            date: new Date().toLocaleDateString()
        };
        
        lastSpinResults = [luckyPerson];
        winners.push(luckyPerson);
        
        saveData(); 
        appendToPermanentHistory([luckyPerson]); // Lưu lịch sử gốc
        updateSidebar();
        
        setTimeout(() => {
            isSpinning = false;
            rotationSpeed = 0.002;
            stopSpinSound();
            showLuckyResult(luckyPerson);
            if (dom.btnExport) dom.btnExport.disabled = false;
        }, CONFIG.SPIN_TIME);
    }, 50);
}

// ======================== LỚP BẢO MẬT 1: LÀM MỚI PHIÊN (MENU CHÍNH) ========================
function confirmResetSession() {
    if (confirm(
        "🔄 LÀM MỚI MÀN HÌNH?\n\n" +
        "• Danh sách hiển thị bên phải sẽ bị xóa.\n" +
        "• Dữ liệu người chơi sẽ được nạp lại từ đầu.\n" +
        "• NHƯNG: Lịch sử trúng thưởng trong 'Xem Lịch Sử' VẪN ĐƯỢC GIỮ NGUYÊN.\n\n" +
        "Bạn muốn tiếp tục không?"
    )) {
        // Chỉ xóa key Session, giữ nguyên key History
        localStorage.removeItem(CONFIG.STORAGE_KEY);
        location.reload();
    }
}

// ======================== LỚP BẢO MẬT 2: XÓA VĨNH VIỄN (TRONG MODAL) ========================
function showHistory() {
    const tbody = document.getElementById('historyTableBody');
    const modal = document.getElementById('historyModal');
    if (!tbody || !modal) return;

    tbody.innerHTML = '';
    
    // Lấy dữ liệu từ HISTORY_KEY (Gốc) chứ không phải từ winners (Session)
    let fullHistory = [];
    const historyJson = localStorage.getItem(CONFIG.HISTORY_KEY);
    if (historyJson) {
        try { fullHistory = JSON.parse(historyJson); } catch(e) {}
    }
    
    // Đảo ngược để mới nhất lên đầu
    fullHistory.reverse();

    if (fullHistory.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="padding: 20px;">Chưa có dữ liệu lịch sử nào</td></tr>';
    } else {
        fullHistory.forEach((w, index) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${fullHistory.length - index}</td>
                <td style="color: #ccc;">${w.timestamp} <small>(${w.date})</small></td>
                <td style="font-weight: bold; color: #ffd700;">${w.id}</td>
                <td style="text-align: left; padding-left: 20px;">${w.name}</td>
                <td><span class="w-prize-tag">${w.prizeName}</span></td>
            `;
            tbody.appendChild(tr);
        });
    }
    modal.style.display = 'flex';
}

function confirmDeletePermanentHistory() {
    const code = prompt("🚨 BÁO ĐỘNG ĐỎ: XÓA DỮ LIỆU GỐC 🚨\n\nBạn đang yêu cầu xóa vĩnh viễn toàn bộ lịch sử trúng thưởng.\nHành động này không thể phục hồi.\n\nNhập chữ 'XOA' để xác nhận:");
    
    if (code && code.toUpperCase() === 'XOA') {
        // Xóa cả 2 Key
        localStorage.removeItem(CONFIG.HISTORY_KEY);
        localStorage.removeItem(CONFIG.STORAGE_KEY);
        alert("Đã xóa sạch toàn bộ dữ liệu hệ thống.");
        location.reload();
    } else if (code !== null) {
        alert("Mã xác nhận không đúng. Hủy bỏ.");
    }
}

// ======================== XUẤT EXCEL TOÀN BỘ LỊCH SỬ ========================
async function exportHistory() {
    let fullHistory = [];
    const historyJson = localStorage.getItem(CONFIG.HISTORY_KEY);
    if (historyJson) {
        try { fullHistory = JSON.parse(historyJson); } catch(e) {}
    }

    if (fullHistory.length === 0) { alert("Chưa có lịch sử để xuất!"); return; }
    
    let csvContent = "\uFEFFSTT,Mã Nhân Viên,Họ Và Tên,Giải Thưởng,Thời Gian,Ngày\n";
    fullHistory.forEach((w, index) => { 
        csvContent += `${index+1},${w.id},"${w.name}",${w.prizeName},${w.timestamp},${w.date}\n`; 
    });
    
    downloadCSV(csvContent, `LICH_SU_GOC_ALL_${new Date().toISOString().slice(0,10)}.csv`);
}

function exportWinners() {
    // Xuất phiên hiện tại
    if (winners.length === 0) { alert("Phiên này chưa có kết quả!"); return; }
    let csvContent = "\uFEFFMã Nhân Viên,Họ Và Tên,Giải Thưởng,Thời Gian,Ngày\n";
    winners.forEach(w => { 
        csvContent += `${w.id},"${w.name}",${w.prizeName},${w.timestamp},${w.date}\n`; 
    });
    downloadCSV(csvContent, `KetQua_Phien_${new Date().toISOString().slice(0,10)}.csv`);
}

function downloadCSV(content, fileName) {
    try {
        const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    } catch (err) { console.error('Lỗi xuất file:', err); }
}

// ======================== UI HELPER FUNCTIONS ========================
function startRollingEffect(list, title) {
    dom.modal.style.display = 'flex'; dom.modalTitle.innerText = title;
    dom.rollingGrid.innerHTML = ''; dom.btnCloseModal.classList.remove('active');
    dom.btnCloseModal.innerText = "ĐANG QUAY SỐ..."; dom.btnCloseModal.disabled = true;
    playResultSound();
    
    let chunks = [], chunkIndex = 0;
    for (let i = 0; i < list.length; i += CONFIG.GRID_COLS) chunks.push(list.slice(i, i + CONFIG.GRID_COLS));
    
    if (rollInterval) clearInterval(rollInterval);
    const addRow = () => {
        if (chunkIndex >= chunks.length) {
            clearInterval(rollInterval);
            dom.btnCloseModal.classList.add('active'); dom.btnCloseModal.disabled = false;
            dom.btnCloseModal.innerText = "HOÀN TẤT - ĐÓNG"; fireConfetti(); return;
        }
        const rowDiv = document.createElement('div'); rowDiv.className = 'rolling-row row-enter';
        chunks[chunkIndex].forEach(w => {
            rowDiv.innerHTML += `<div class="grid-winner-item"><div class="gw-name">${w.name}</div><div class="gw-id">${w.id}</div></div>`;
        });
        while (rowDiv.children.length < CONFIG.GRID_COLS) rowDiv.innerHTML += '<div class="grid-winner-item"></div>';
        dom.rollingGrid.appendChild(rowDiv);
        const rows = dom.rollingGrid.getElementsByClassName('rolling-row');
        if (rows.length > 7) {
            const f = rows[0]; f.classList.remove('row-enter'); f.classList.add('row-exit');
            setTimeout(() => { if(f.parentNode) f.parentNode.removeChild(f); }, 750);
        }
        chunkIndex++;
    };
    addRow(); rollInterval = setInterval(addRow, CONFIG.SCROLL_SPEED);
}

function showLuckyResult(w) {
    dom.modal.style.display = 'flex'; dom.modalTitle.innerText = "✨ LỘC BẤT NGỜ ✨";
    dom.rollingGrid.innerHTML = `<div style="display:flex;justify-content:center;align-items:center;height:100%;width:100%;"><div class="lucky-result-box"><div class="lucky-title">CHÚC MỪNG</div><div class="lucky-name">${w.name}</div><div class="lucky-id">Mã NV: ${w.id}</div><div class="lucky-prize">🎁 LỘC BẤT NGỜ 🎁</div></div></div>`;
    playResultSound(); dom.btnCloseModal.innerText = "HOÀN TẤT"; dom.btnCloseModal.disabled = false; dom.btnCloseModal.classList.add('active'); fireConfetti(); setButtonsState(false);
}

function setButtonsState(disabled) {
    dom.btnSpin.disabled = disabled || participants.length === 0 || !currentPrizeConfig || currentPrizeConfig.quantity <= 0;
    if (dom.toggleLucky && dom.toggleLucky.checked) dom.btnLucky.disabled = disabled || allParticipants.length === 0;
    else dom.btnLucky.disabled = true;
    if (dom.btnExport) dom.btnExport.disabled = disabled || winners.length === 0;
}
function shuffle(arr) { let i = arr.length, r; while (i != 0) { r = Math.floor(Math.random() * i); i--; [arr[i], arr[r]] = [arr[r], arr[i]]; } return arr; }
function fireConfetti() { if (typeof confetti === 'function') confetti({ particleCount: 1000, spread: 360, startVelocity: 60, origin: { y: 0.5 }, colors: ['#ffd700', '#ffffff', '#ff0000'] }); }
function updateSidebar() {
    if (!dom.sidebarList) return; dom.sidebarList.innerHTML = '';
    if (winners.length === 0) { dom.sidebarList.innerHTML = '<div style="text-align: center; color: #ffcccb; margin-top: 20px;">Chưa có kết quả</div>'; return; }
    const frag = document.createDocumentFragment();
    [...winners].reverse().forEach(w => {
        const div = document.createElement('div'); div.className = 'winner-card';
        div.innerHTML = `<div class="w-name">${w.name}</div><div class="w-info"><span class="w-id">MNV: ${w.id}</span><span class="w-prize-tag">${w.prizeName}</span></div>`;
        frag.appendChild(div);
    }); dom.sidebarList.appendChild(frag);
}
function closeModal() { stopResultSound(); dom.modal.style.display = 'none'; setButtonsState(false); }
function closeHistory() { const m = document.getElementById('historyModal'); if (m) m.style.display = 'none'; }
function initVisuals() {
    dom.tagCloud.innerHTML = ''; tags = [];
    const d = allParticipants.length > CONFIG.MAX_VISUAL_TAGS ? shuffle([...allParticipants]).slice(0, CONFIG.MAX_VISUAL_TAGS) : allParticipants;
    d.forEach((p, i) => {
        const phi = Math.acos(-1 + (2 * i) / d.length), theta = Math.sqrt(d.length * Math.PI) * phi, el = document.createElement('div');
        el.className = 'tag-element'; el.innerText = p.name; dom.tagCloud.appendChild(el);
        tags.push({ el, x: sphereRadius * Math.cos(theta) * Math.sin(phi), y: sphereRadius * Math.sin(theta) * Math.sin(phi), z: sphereRadius * Math.cos(phi) });
    });
}
function animate() {
    angleX += rotationSpeed; angleY += rotationSpeed;
    tags.forEach(t => {
        const x = t.x * Math.cos(angleY) - t.z * Math.sin(angleY), z = t.z * Math.cos(angleY) + t.x * Math.sin(angleY), y = t.y;
        const yP = y * Math.cos(angleX) - z * Math.sin(angleX), zP = z * Math.cos(angleX) + y * Math.sin(angleX);
        const s = (zP + sphereRadius * 2) / (sphereRadius * 3);
        t.el.style.transform = `translate3d(${x}px, ${yP}px, ${zP}px) scale(${s})`; t.el.style.opacity = Math.max(0.1, Math.min(1, (zP + sphereRadius) / (sphereRadius * 2))); t.el.style.zIndex = Math.floor(zP);
        t.el.style.color = isSpinning ? '#fff' : 'rgba(255, 215, 0, 0.6)'; t.el.style.textShadow = isSpinning ? '0 0 10px #ffd700' : 'none';
    }); animationFrameId = requestAnimationFrame(animate);
}
function playSpinSound() { spinSound.currentTime = 0; spinSound.play().catch(e=>{}); }
function stopSpinSound() { spinSound.pause(); spinSound.currentTime = 0; }
function playResultSound() { resultSound.currentTime = 0; resultSound.play().catch(e=>{}); }
function stopResultSound() { resultSound.pause(); resultSound.currentTime = 0; }
function setupBeforeUnload() {
    window.addEventListener('beforeunload', function (e) {
        if (winners.length > 0 && !localStorage.getItem('forceRefresh')) { e.preventDefault(); e.returnValue = ''; return ''; }
    });
}
function checkSystemReady() {
    dom.btnSpin.disabled = !(participants.length > 0 && currentPrizeConfig && currentPrizeConfig.quantity > 0);
    if (dom.toggleLucky && dom.toggleLucky.checked) dom.btnLucky.disabled = allParticipants.length === 0;
}
function updateStatus(id, t, type) { const el = document.getElementById(id); if (el) { const v = el.querySelector('.val'); if (v) { v.innerText = t; v.className = `val ${type}`; } } }
function toggleSidebar() { document.getElementById('adminPanel').classList.toggle('active'); }
function switchTab(t) { document.querySelectorAll('.tab-content').forEach(e=>e.classList.remove('active')); document.querySelectorAll('.tab-btn').forEach(e=>e.classList.remove('active')); document.getElementById(t).classList.add('active'); const idx = t==='tab-winners'?0:1; document.querySelectorAll('.tab-btn')[idx].classList.add('active'); }
function toggleLuckyBtn() { const c = document.getElementById('toggleLucky'), b = document.getElementById('btnLucky'); if (c && b) { b.style.display = c.checked?'block':'none'; setButtonsState(isSpinning); } }
async function fetchExcelFile(u) { const r = await fetch(u), b = await r.arrayBuffer(), w = XLSX.read(b, {type:'array'}); return XLSX.utils.sheet_to_json(w.Sheets[w.SheetNames[0]], {header:1}); }
const s = document.createElement('style'); s.textContent = `.lucky-result-box { transform: scale(1.8); width: 350px; padding: 30px; background: linear-gradient(135deg, #ff0000, #ffd700); border: 3px solid #fff; box-shadow: 0 0 80px #ffd700; border-radius: 15px; text-align: center; } .lucky-title { font-size: 24px; font-weight: 900; color: #fff; margin-bottom: 5px; font-family: 'Orbitron'; text-shadow: 2px 2px 4px #000; } .lucky-name { font-size: 28px; font-weight: 900; color: #fff; margin-bottom: 10px; font-family: 'Orbitron'; text-shadow: 2px 2px 4px #000; } .lucky-id { font-size: 22px; color: #800000; font-weight: bold; margin-bottom: 15px; } .lucky-prize { font-size: 20px; color: #fff; margin-top: 15px; font-style: italic; background: rgba(0,0,0,0.3); padding: 10px; border-radius: 10px; }`; document.head.appendChild(s);