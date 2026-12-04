const video = document.getElementById("video");
const previewStartBtn = document.getElementById("previewStartBtn");
const startBtn = document.getElementById("startBtn");
const switchBtn = document.getElementById("switchBtn");
const captureBtn = document.getElementById("captureBtn");
const recordBtn = document.getElementById("recordBtn");
const installBtn = document.getElementById("installBtn");
const status = document.getElementById("status");
const resolution = document.getElementById("resolution");
const cameraHelp = document.getElementById("cameraHelp");
const cameraState = document.getElementById("cameraState");
const cameraResolution = document.getElementById("cameraResolution");
const zoomRange = document.getElementById("zoomRange");
const zoomValue = document.getElementById("zoomValue");
const galleryGrid = document.getElementById("galleryGrid");
const galleryCount = document.getElementById("galleryCount");
const emptyGallery = document.getElementById("emptyGallery");
const mediaViewer = document.getElementById("mediaViewer");
const viewerTitle = document.getElementById("viewerTitle");
const viewerImage = document.getElementById("viewerImage");
const viewerVideo = document.getElementById("viewerVideo");
const closeViewerBtn = document.getElementById("closeViewerBtn");
const templateButtons = document.querySelectorAll("[data-template]");

const templates = {
  natural: { name: "Natural", filter: "none" },
  hdr: { name: "HDR Pop", filter: "contrast(1.18) saturate(1.3)" },
  warm: { name: "Warm Glow", filter: "sepia(0.18) saturate(1.16) contrast(1.04)" },
  cinematic: { name: "Cinematic", filter: "contrast(1.16) saturate(0.82) brightness(0.96)" },
  mono: { name: "Mono", filter: "grayscale(1) contrast(1.12)" }
};

const maxGalleryItems = 8;
const maxDigitalZoom = 4;
const galleryItems = [];
let stream = null;
let facingMode = "environment";
let zoomMode = "digital";
let currentZoom = 1;
let installPrompt = null;
let selectedTemplate = "natural";
let viewingItem = null;
let recorder = null;
let recorderStream = null;
let recordingCanvas = null;
let recordingFrame = null;
let recordingChunks = [];

function isRecording() {
  return recorder && recorder.state !== "inactive";
}

function stopCamera() {
  if (isRecording()) recorder.stop();
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
    stream = null;
  }
  video.srcObject = null;
  video.style.transform = "";
  zoomMode = "digital";
  currentZoom = 1;
  zoomRange.value = "1";
  zoomValue.value = "1×";
  cameraState.textContent = "● CAMERA OFF";
  cameraResolution.textContent = "CAMERA OFF";
  cameraHelp.hidden = true;
  previewStartBtn.hidden = false;
  previewStartBtn.disabled = false;
  previewStartBtn.textContent = "Start Camera";
  captureBtn.disabled = true;
  recordBtn.disabled = true;
  switchBtn.disabled = true;
  zoomRange.disabled = true;
}

function showCameraError(error) {
  if (error.name === "NotAllowedError" || error.name === "SecurityError") {
    const help = "Camera is blocked: tap the lock/site icon by the address bar → Site settings → Camera → Allow. On Android, also allow Camera for your browser in phone Settings. Reload this page, then tap Retry Camera.";
    status.textContent = help;
    cameraHelp.textContent = help;
    cameraHelp.hidden = false;
    cameraState.textContent = "● BLOCKED";
    cameraResolution.textContent = "CAMERA BLOCKED";
    resolution.textContent = "Camera permission blocked";
    return;
  }

  const messages = {
    NotFoundError: "No camera was found on this device.",
    NotReadableError: "The camera is busy or unavailable. Close other apps using it and try again.",
    OverconstrainedError: "This camera cannot meet the requested settings. Try another camera."
  };
  status.textContent = messages[error.name] ||
    `Could not start the camera: ${error.message || "unknown error"}`;
  resolution.textContent = "Camera unavailable";
  cameraState.textContent = "● UNAVAILABLE";
  cameraResolution.textContent = "CAMERA UNAVAILABLE";
}

async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    status.textContent = "Camera access requires a supported browser and a secure HTTPS connection (or localhost).";
    resolution.textContent = "Camera needs HTTPS or localhost";
    previewStartBtn.textContent = "Open on HTTPS / localhost";
    previewStartBtn.disabled = true;
    return;
  }

  stopCamera();
  startBtn.disabled = true;
  previewStartBtn.disabled = true;
  previewStartBtn.textContent = "Starting camera…";
  cameraState.textContent = "● STARTING";
  cameraResolution.textContent = "CAMERA STARTING";
  resolution.textContent = "Starting camera…";
  status.textContent = "Starting camera…";

  try {
    let cameraPermission;
    if (navigator.permissions && typeof navigator.permissions.query === "function") {
      try {
        cameraPermission = (await navigator.permissions.query({ name: "camera" })).state;
      } catch (error) {
        if (error.name !== "TypeError" && error.name !== "NotSupportedError") {
          throw error;
        }
      }
    }

    if (cameraPermission === "denied") {
      showCameraError({ name: "NotAllowedError" });
      return;
    }

    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 }
      }
    });

    video.srcObject = stream;
    await video.play();

    const track = stream.getVideoTracks()[0];
    const settings = track.getSettings();
    const capabilities = typeof track.getCapabilities === "function"
      ? track.getCapabilities()
      : {};

    resolution.textContent = settings.width && settings.height
      ? `${settings.width} × ${settings.height}`
      : "Camera active";
    cameraState.textContent = "● LIVE";
    cameraResolution.textContent = settings.width && settings.height
      ? `PREVIEW ${settings.width}×${settings.height}`
      : "CAMERA ACTIVE";
    captureBtn.disabled = false;
    recordBtn.disabled = false;
    switchBtn.disabled = false;
    configureZoom(capabilities.zoom);
    applySelectedTemplate();
    previewStartBtn.hidden = true;
    status.textContent = "Camera ready. Choose a look, then capture a photo or record a video.";
  } catch (error) {
    stopCamera();
    showCameraError(error);
  } finally {
    startBtn.disabled = false;
    previewStartBtn.disabled = false;
    previewStartBtn.hidden = Boolean(stream);
    if (!stream && previewStartBtn.textContent !== "Open on HTTPS / localhost") {
      previewStartBtn.textContent = "Retry Camera";
    }
  }
}

function configureZoom(zoomCapability) {
  const supportsCameraZoom = zoomCapability &&
    Number.isFinite(zoomCapability.min) &&
    Number.isFinite(zoomCapability.max) &&
    zoomCapability.max > zoomCapability.min;

  zoomMode = supportsCameraZoom ? "hardware" : "digital";
  zoomRange.min = supportsCameraZoom ? String(zoomCapability.min) : "1";
  zoomRange.max = supportsCameraZoom ? String(zoomCapability.max) : String(maxDigitalZoom);
  zoomRange.step = supportsCameraZoom ? String(zoomCapability.step || 0.1) : "0.1";
  zoomRange.value = String(supportsCameraZoom
    ? Math.max(zoomCapability.min, Math.min(1, zoomCapability.max))
    : 1);
  currentZoom = Number(zoomRange.value);
  zoomRange.disabled = false;
  updateZoomPreview();
}

function updateZoomPreview() {
  currentZoom = Number(zoomRange.value);
  zoomValue.value = `${currentZoom.toFixed(1)}×${zoomMode === "digital" ? " digital" : ""}`;
  video.style.transform = zoomMode === "digital" && currentZoom > 1
    ? `scale(${currentZoom})`
    : "";
}

async function changeZoom() {
  const track = stream && stream.getVideoTracks()[0];
  if (!track) return;

  updateZoomPreview();
  if (zoomMode === "digital") return;

  try {
    await track.applyConstraints({ advanced: [{ zoom: currentZoom }] });
  } catch (error) {
    zoomMode = "digital";
    zoomRange.min = "1";
    zoomRange.max = String(maxDigitalZoom);
    zoomRange.step = "0.1";
    zoomRange.value = String(Math.min(currentZoom, maxDigitalZoom));
    updateZoomPreview();
    status.textContent = `Camera zoom is unavailable; using digital zoom. ${error.message || ""}`.trim();
  }
}

function applySelectedTemplate() {
  video.style.filter = templates[selectedTemplate].filter;
}

function selectTemplate(event) {
  const button = event.currentTarget;
  selectedTemplate = button.dataset.template;
  templateButtons.forEach(templateButton => {
    const active = templateButton === button;
    templateButton.classList.toggle("is-active", active);
    templateButton.setAttribute("aria-pressed", String(active));
  });
  applySelectedTemplate();
  status.textContent = `${templates[selectedTemplate].name} look selected for the next photo or video.`;
}

async function switchCamera() {
  facingMode = facingMode === "environment" ? "user" : "environment";
  await startCamera();
}

function downloadCapture(url, filename) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.position = "fixed";
  link.style.left = "-10000px";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function fileExtension(blob, kind) {
  if (blob.type.includes("mp4")) return "mp4";
  if (blob.type.includes("png")) return "png";
  return kind === "video" ? "webm" : "jpg";
}

function captureFilename(kind, blob) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  return `Basit-HDR-${kind}-${timestamp}.${fileExtension(blob, kind)}`;
}

function openGalleryViewer(item) {
  viewingItem = item;
  const isVideo = item.kind === "video";
  viewerTitle.textContent = `${isVideo ? "Video" : "Photo"} preview`;
  viewerImage.hidden = isVideo;
  viewerVideo.hidden = !isVideo;

  if (isVideo) {
    viewerImage.removeAttribute("src");
    viewerVideo.src = item.url;
    viewerVideo.load();
  } else {
    viewerVideo.pause();
    viewerVideo.removeAttribute("src");
    viewerImage.src = item.url;
    viewerImage.alt = `${item.kind} captured with ${item.templateName}`;
  }

  if (!mediaViewer.open) mediaViewer.showModal();
}

function addToGallery(blob, kind, dimensions) {
  const filename = captureFilename(kind, blob);
  const item = {
    blob,
    kind,
    filename,
    templateName: templates[selectedTemplate].name,
    url: URL.createObjectURL(blob)
  };
  const card = document.createElement("article");
  card.className = "gallery-card";

  const preview = document.createElement(kind === "video" ? "video" : "img");
  preview.src = item.url;
  if (kind === "video") {
    preview.controls = true;
    preview.muted = true;
    preview.loop = true;
    preview.playsInline = true;
  } else {
    preview.alt = `${templates[selectedTemplate].name} captured photo`;
  }
  card.appendChild(preview);

  const title = document.createElement("h3");
  title.textContent = `${kind === "video" ? "Video" : "Photo"} · ${templates[selectedTemplate].name}`;
  card.appendChild(title);

  const detail = document.createElement("p");
  detail.textContent = dimensions || new Date().toLocaleString();
  card.appendChild(detail);

  const actions = document.createElement("div");
  actions.className = "gallery-actions";

  const view = document.createElement("button");
  view.type = "button";
  view.textContent = "View";
  view.className = "gallery-view";
  view.setAttribute("aria-label", `View ${kind}`);
  view.addEventListener("click", () => openGalleryViewer(item));
  actions.appendChild(view);

  const download = document.createElement("a");
  download.href = item.url;
  download.download = filename;
  download.textContent = "Download";
  download.className = "gallery-download";
  actions.appendChild(download);

  const share = document.createElement("button");
  share.type = "button";
  share.textContent = "Save / Share";
  share.className = "gallery-share";
  share.addEventListener("click", () => shareToDevice(item));
  actions.appendChild(share);
  card.appendChild(actions);

  item.card = card;
  galleryItems.unshift(item);
  galleryGrid.prepend(card);
  emptyGallery.hidden = true;
  galleryCount.textContent = `(${galleryItems.length})`;
  downloadCapture(item.url, filename);

  while (galleryItems.length > maxGalleryItems) {
    const removed = galleryItems.pop();
    if (removed === viewingItem && mediaViewer.open) mediaViewer.close();
    removed.card.remove();
    URL.revokeObjectURL(removed.url);
  }
  galleryCount.textContent = `(${galleryItems.length})`;
}

async function shareToDevice(item) {
  if (typeof File === "undefined" || typeof navigator.share !== "function") {
    status.textContent = "File sharing is not supported here. Use Download and open the file in your Photos or Gallery app.";
    return;
  }

  const file = new File([item.blob], item.filename, { type: item.blob.type });
  if (navigator.canShare && !navigator.canShare({ files: [file] })) {
    status.textContent = "This browser cannot share this file. Use Download and open it in your Photos or Gallery app.";
    return;
  }

  try {
    await navigator.share({ files: [file], title: "Save camera capture" });
    status.textContent = "Shared. Choose Photos, Gallery, or Save on your device if available.";
  } catch (error) {
    status.textContent = error.name === "AbortError"
      ? "Sharing cancelled."
      : `Could not share this file: ${error.message || "unknown error"}`;
  }
}

function createCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser could not prepare the photo.");
  context.filter = templates[selectedTemplate].filter;
  drawZoomedFrame(context, width, height);
  return canvas;
}

function drawZoomedFrame(context, width, height) {
  if (zoomMode !== "digital" || currentZoom <= 1) {
    context.drawImage(video, 0, 0, width, height);
    return;
  }

  const sourceWidth = video.videoWidth / currentZoom;
  const sourceHeight = video.videoHeight / currentZoom;
  const sourceX = (video.videoWidth - sourceWidth) / 2;
  const sourceY = (video.videoHeight - sourceHeight) / 2;
  context.drawImage(
    video,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    0,
    0,
    width,
    height
  );
}

function canvasToJpeg(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error("The browser could not encode the photo."));
    }, "image/jpeg", 0.95);
  });
}

async function capturePhoto() {
  const track = stream && stream.getVideoTracks()[0];
  if (!track || !video.videoWidth) {
    status.textContent = "Start the camera and wait for the preview before taking a photo.";
    return;
  }

  captureBtn.disabled = true;
  status.textContent = `Capturing ${templates[selectedTemplate].name} photo…`;

  try {
    let photo;
    let dimensions;
    if (selectedTemplate === "natural" &&
        !(zoomMode === "digital" && currentZoom > 1) &&
        typeof ImageCapture !== "undefined") {
      try {
        photo = await new ImageCapture(track).takePhoto();
      } catch (error) {
        if (error.name !== "NotSupportedError" && error.name !== "InvalidStateError") {
          throw error;
        }
      }
    }

    if (!photo) {
      const canvas = createCanvas(video.videoWidth, video.videoHeight);
      photo = await canvasToJpeg(canvas);
      dimensions = `${canvas.width}×${canvas.height} preview resolution`;
    }

    addToGallery(photo, "photo", dimensions);
    status.textContent = `Photo captured. If the browser did not download it, use the Download button in the gallery.`;
  } catch (error) {
    status.textContent = `Could not capture photo: ${error.message || "unknown error"}`;
  } finally {
    captureBtn.disabled = !stream || isRecording();
  }
}

function getRecordingMimeType() {
  if (typeof MediaRecorder.isTypeSupported !== "function") return "";
  const candidates = [
    "video/mp4;codecs=avc1.42E01E",
    "video/mp4",
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm"
  ];
  return candidates.find(type => MediaRecorder.isTypeSupported(type)) || "";
}

function updateRecordingFrame(context, width, height) {
  if (!isRecording()) return;
  context.filter = templates[selectedTemplate].filter;
  drawZoomedFrame(context, width, height);
  recordingFrame = requestAnimationFrame(() => updateRecordingFrame(context, width, height));
}

function setRecordingUi(recording) {
  recordBtn.textContent = recording ? "⏹ Stop Recording" : "⏺ Record Video";
  recordBtn.classList.toggle("is-recording", recording);
  captureBtn.disabled = recording || !stream;
  switchBtn.disabled = recording || !stream;
  startBtn.disabled = recording;
}

function finishRecording() {
  if (recordingFrame !== null) cancelAnimationFrame(recordingFrame);
  recordingFrame = null;
  if (recorderStream) recorderStream.getTracks().forEach(track => track.stop());
  recorderStream = null;
  recordingCanvas = null;
  setRecordingUi(false);

  const type = recorder && recorder.mimeType || "video/webm";
  const recording = new Blob(recordingChunks, { type });
  recordingChunks = [];
  recorder = null;

  if (!recording.size) {
    status.textContent = "The video recorder produced no file.";
    return;
  }

  addToGallery(recording, "video", "Recorded from the live preview");
  status.textContent = "Video captured. If the browser did not download it, use the Download button in the gallery.";
}

async function toggleRecording() {
  if (isRecording()) {
    recorder.stop();
    status.textContent = "Finishing video…";
    return;
  }

  if (!stream || !video.videoWidth || !video.videoHeight) {
    status.textContent = "Start the camera before recording a video.";
    return;
  }
  if (typeof MediaRecorder === "undefined" ||
      typeof HTMLCanvasElement.prototype.captureStream !== "function") {
    status.textContent = "Video recording with templates is not supported by this browser.";
    return;
  }

  const scale = Math.min(1, 1280 / video.videoWidth, 720 / video.videoHeight);
  const width = Math.max(1, Math.round(video.videoWidth * scale));
  const height = Math.max(1, Math.round(video.videoHeight * scale));

  try {
    recordingCanvas = document.createElement("canvas");
    recordingCanvas.width = width;
    recordingCanvas.height = height;
    const context = recordingCanvas.getContext("2d");
    if (!context) throw new Error("This browser could not prepare the video.");
    context.filter = templates[selectedTemplate].filter;
    context.drawImage(video, 0, 0, width, height);
    recorderStream = recordingCanvas.captureStream(24);
    const mimeType = getRecordingMimeType();
    recorder = mimeType
      ? new MediaRecorder(recorderStream, { mimeType })
      : new MediaRecorder(recorderStream);
    recordingChunks = [];
    recorder.addEventListener("dataavailable", event => {
      if (event.data.size) recordingChunks.push(event.data);
    });
    recorder.addEventListener("stop", finishRecording, { once: true });
    recorder.addEventListener("error", event => {
      status.textContent = `Video recording failed: ${event.error && event.error.message || "unknown error"}`;
    });
    recorder.start(1000);
    setRecordingUi(true);
    updateRecordingFrame(context, width, height);
    status.textContent = `Recording ${templates[selectedTemplate].name} video at ${width}×${height}. Tap Stop Recording to finish.`;
  } catch (error) {
    if (recorderStream) recorderStream.getTracks().forEach(track => track.stop());
    recorderStream = null;
    recordingCanvas = null;
    recorder = null;
    setRecordingUi(false);
    status.textContent = `Could not start video recording: ${error.message || "unknown error"}`;
  }
}

async function installApp() {
  if (!installPrompt) {
    status.textContent = "Open this app over HTTPS (or localhost), then use your browser menu: “Install app” or “Add to Home Screen”.";
    return;
  }

  installPrompt.prompt();
  const choice = await installPrompt.userChoice;
  status.textContent = choice.outcome === "accepted"
    ? "App installation started."
    : "Installation was cancelled.";
  installPrompt = null;
}

startBtn.addEventListener("click", startCamera);
previewStartBtn.addEventListener("click", startCamera);
switchBtn.addEventListener("click", switchCamera);
captureBtn.addEventListener("click", capturePhoto);
recordBtn.addEventListener("click", toggleRecording);
zoomRange.addEventListener("input", changeZoom);
installBtn.addEventListener("click", installApp);
closeViewerBtn.addEventListener("click", () => mediaViewer.close());
mediaViewer.addEventListener("close", () => {
  viewerVideo.pause();
  viewerVideo.removeAttribute("src");
  viewerImage.removeAttribute("src");
  viewingItem = null;
});
templateButtons.forEach(button => button.addEventListener("click", selectTemplate));

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
});

window.addEventListener("appinstalled", () => {
  status.textContent = "Basit HDR Camera was installed.";
  installPrompt = null;
});

window.addEventListener("pagehide", () => {
  stopCamera();
  galleryItems.forEach(item => URL.revokeObjectURL(item.url));
});

if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js")
      .catch(error => console.error("Offline support could not be enabled:", error));
  });
}
