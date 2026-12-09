const btnRecord = document.getElementById("btnRecord");
const btnClear = document.getElementById("btnClear");
const langSelect = document.getElementById("langSelect");
const transcript = document.getElementById("transcript");
const statusDot = document.getElementById("statusDot");
const statusText = document.getElementById("statusText");
const detectedLang = document.getElementById("detectedLang");

let ws = null;
let mediaStream = null;
let audioContext = null;
let processor = null;
let recording = false;

function getWsUrl() {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const lang = langSelect.value;
    const params = lang ? `?language=${lang}` : "";
    return `${proto}//${location.host}/ws/stt${params}`;
}

function setStatus(state, text) {
    statusDot.className = "status-dot " + state;
    statusText.textContent = text;
}

function connectWebSocket() {
    ws = new WebSocket(getWsUrl());

    ws.onopen = () => {
        setStatus("connected", "Connected");
        btnRecord.disabled = false;
    };

    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.error) {
            setStatus("", "Error: " + data.error);
            return;
        }
        if (data.text) {
            appendText(data.text);
        }
        if (data.language) {
            detectedLang.textContent = data.language;
        }
    };

    ws.onclose = () => {
        setStatus("", "Disconnected");
        btnRecord.disabled = true;
        if (recording) stopRecording();
        setTimeout(connectWebSocket, 3000);
    };

    ws.onerror = () => {
        setStatus("", "Connection error");
    };
}

function appendText(text) {
    const el = document.createElement("div");
    el.className = "chunk chunk-new";
    el.textContent = text;
    transcript.appendChild(el);
    transcript.scrollTop = transcript.scrollHeight;

    setTimeout(() => el.classList.remove("chunk-new"), 2000);
}

async function startRecording() {
    // Reconnect WebSocket with selected language
    if (ws) ws.close();
    await new Promise((resolve) => {
        ws = new WebSocket(getWsUrl());
        ws.onopen = () => { setStatus("connected", "Connected"); resolve(); };
        ws.onmessage = (event) => {
            const data = JSON.parse(event.data);
            if (data.error) { setStatus("", "Error: " + data.error); return; }
            if (data.text) appendText(data.text);
            if (data.language) detectedLang.textContent = data.language;
        };
        ws.onclose = () => { if (recording) stopRecording(); };
    });

    try {
        mediaStream = await navigator.mediaDevices.getUserMedia({
            audio: {
                sampleRate: 16000,
                channelCount: 1,
                echoCancellation: true,
                noiseSuppression: true,
            },
        });
    } catch (err) {
        alert("Microphone access denied: " + err.message);
        return;
    }

    audioContext = new AudioContext({ sampleRate: 16000 });
    const source = audioContext.createMediaStreamSource(mediaStream);

    processor = audioContext.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = (e) => {
        if (!recording || !ws || ws.readyState !== WebSocket.OPEN) return;

        const float32 = e.inputBuffer.getChannelData(0);
        ws.send(float32.buffer);
    };

    source.connect(processor);
    processor.connect(audioContext.destination);

    recording = true;
    btnRecord.textContent = "Stop";
    btnRecord.classList.add("recording");
    setStatus("recording", "Recording...");
}

function stopRecording() {
    recording = false;

    if (processor) {
        processor.disconnect();
        processor = null;
    }
    if (audioContext) {
        audioContext.close();
        audioContext = null;
    }
    if (mediaStream) {
        mediaStream.getTracks().forEach((t) => t.stop());
        mediaStream = null;
    }

    btnRecord.textContent = "Start";
    btnRecord.classList.remove("recording");
    setStatus("connected", "Connected");
}

btnRecord.addEventListener("click", () => {
    if (recording) {
        stopRecording();
    } else {
        startRecording();
    }
});

btnClear.addEventListener("click", () => {
    transcript.innerHTML = "";
    detectedLang.textContent = "-";
});

connectWebSocket();
