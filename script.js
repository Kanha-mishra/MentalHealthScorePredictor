// ---------- Settings ----------
// Change this if your uvicorn server runs on a different port.
const API_BASE_URL = "https://mentalhealthscorepredictor-q6ny.onrender.com";
const PREDICT_URL = `${API_BASE_URL}/predict`;
// The ring fills according to score / SCORE_MAX. Adjust if your model's scale differs.
const SCORE_MAX = 100;
const RING_LENGTH = 326.73; // circumference of the SVG circle (2 * PI * 52)

// ---------- Field definitions (names match the Pydantic model exactly) ----------
const FIELDS = [
  { name: "Age", type: "int", min: 10, max: 100, label: "Age" },
  { name: "Gender", type: "text", label: "Gender" },
  { name: "Country", type: "text", label: "Country" },
  { name: "Academic_Level", type: "text", label: "Academic level" },
  { name: "Most_Used_Platform", type: "text", label: "Most used platform" },
  { name: "Purpose_Of_Use", type: "text", label: "Purpose of use" },
  { name: "Avg_Daily_Usage_Hours", type: "float", min: 0, max: 24, label: "Average daily usage" },
  { name: "Daily_Unlocks", type: "int", min: 0, label: "Daily unlocks" },
  { name: "Study_Hours", type: "float", min: 0, max: 24, label: "Study hours" },
  { name: "Physical_Activity_Hours", type: "float", min: 0, max: 24, label: "Physical activity hours" },
  { name: "Sleep_Hours_Per_Night", type: "float", min: 0, max: 24, label: "Sleep hours" },
  { name: "Stress_Level", type: "text", label: "Stress level" },
];

// ---------- Elements ----------
const form = document.getElementById("predictForm");
const predictBtn = document.getElementById("predictBtn");
const btnText = predictBtn.querySelector(".btn-text");
const resetBtn = document.getElementById("resetBtn");
const againBtn = document.getElementById("againBtn");
const alertBox = document.getElementById("alertBox");
const resultCard = document.getElementById("resultCard");
const scoreValue = document.getElementById("scoreValue");
const ringFg = document.getElementById("ringFg");

let isLoading = false;

// ---------- Helpers ----------
function showAlert(message) {
  alertBox.textContent = message;
  alertBox.hidden = false;
}

function hideAlert() {
  alertBox.hidden = true;
  alertBox.textContent = "";
}

function setFieldError(name, message) {
  const input = document.getElementById(name);
  const errorEl = document.querySelector(`.error[data-for="${name}"]`);
  input.closest(".field").classList.toggle("invalid", Boolean(message));
  errorEl.textContent = message || "";
}

function clearErrors() {
  FIELDS.forEach((f) => setFieldError(f.name, ""));
}

function setLoading(loading) {
  isLoading = loading;
  predictBtn.disabled = loading;
  predictBtn.classList.toggle("loading", loading);
  btnText.textContent = loading ? "Predicting…" : "Predict score";
}

// ---------- Validation ----------
// Returns the data object to send, or null if something is invalid.
function validateAndCollect() {
  clearErrors();
  const data = {};
  let firstInvalid = null;

  for (const field of FIELDS) {
    const raw = document.getElementById(field.name).value.trim();
    let error = "";

    if (raw === "") {
      error = field.type === "text" ? "Please choose an option." : "This field is required.";
    } else if (field.type === "text") {
      data[field.name] = raw;
    } else {
      const num = Number(raw);
      if (Number.isNaN(num)) {
        error = "Enter a valid number.";
      } else if (field.type === "int" && !Number.isInteger(num)) {
        error = "Enter a whole number.";
      } else if (field.min !== undefined && num < field.min) {
        error = `${field.label} must be at least ${field.min}.`;
      } else if (field.max !== undefined && num > field.max) {
        error = `${field.label} must be at most ${field.max}.`;
      } else {
        data[field.name] = num;
      }
    }

    if (error) {
      setFieldError(field.name, error);
      if (!firstInvalid) firstInvalid = field.name;
    }
  }

  if (firstInvalid) {
    document.getElementById(firstInvalid).focus();
    return null;
  }
  return data;
}

// ---------- Error message builder ----------
async function buildHttpErrorMessage(response) {
  if (response.status === 422) {
    // FastAPI validation errors: { detail: [ { loc: [...], msg: "..." }, ... ] }
    try {
      const body = await response.json();
      if (Array.isArray(body.detail)) {
        const lines = body.detail.map((d) => `${d.loc[d.loc.length - 1]}: ${d.msg}`);
        return "The server rejected some values. " + lines.join(" | ");
      }
    } catch (_) { /* fall through */ }
    return "The server rejected the submitted values (422). Please check every field.";
  }
  if (response.status >= 500) {
    return "The server hit an error while predicting (" + response.status + "). Check your FastAPI terminal for details.";
  }
  return `Request failed with status ${response.status}.`;
}

// ---------- Result display ----------
function showResult(score) {
  resultCard.hidden = false;

  // Restart the entrance animation each time
  resultCard.style.animation = "none";
  void resultCard.offsetWidth;
  resultCard.style.animation = "";

  // Reset ring, then animate to the new value
  ringFg.style.strokeDashoffset = RING_LENGTH;
  const fraction = Math.min(Math.max(score / SCORE_MAX, 0), 1);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      ringFg.style.strokeDashoffset = RING_LENGTH * (1 - fraction);
    });
  });

  animateNumber(score);
  resultCard.scrollIntoView({ behavior: "smooth", block: "center" });
}

function animateNumber(target) {
  const duration = 1000;
  const start = performance.now();
  function frame(now) {
    const t = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - t, 3);
    scoreValue.textContent = Math.round(target * eased);
    if (t < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// ---------- Submit ----------
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (isLoading) return; // prevent duplicate submissions

  hideAlert();
  const payload = validateAndCollect();
  if (!payload) {
    showAlert("Please fix the highlighted fields and try again.");
    return;
  }

  setLoading(true);
  try {
    const response = await fetch(PREDICT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      showAlert(await buildHttpErrorMessage(response));
      return;
    }

    const result = await response.json();
    const score = result.predicated_mental_health_score; // spelling matches the backend
    if (typeof score !== "number") {
      showAlert("The server replied, but the response did not contain a score.");
      return;
    }
    showResult(score);
  } catch (error) {
    // fetch itself failed: server offline, wrong port, network problem
    showAlert(`Cannot reach the prediction server at ${API_BASE_URL}. Make sure FastAPI is running and the port is correct.`);
  } finally {
    setLoading(false);
  }
});

// ---------- Reset / try again ----------
function resetEverything() {
  form.reset();
  clearErrors();
  hideAlert();
  resultCard.hidden = true;
  ringFg.style.strokeDashoffset = RING_LENGTH;
}

resetBtn.addEventListener("click", resetEverything);

againBtn.addEventListener("click", () => {
  resetEverything();
  window.scrollTo({ top: 0, behavior: "smooth" });
  document.getElementById("Age").focus({ preventScroll: true });
});

// Clear a field's error as soon as the user edits it
FIELDS.forEach((f) => {
  const el = document.getElementById(f.name);
  el.addEventListener("input", () => setFieldError(f.name, ""));
  el.addEventListener("change", () => setFieldError(f.name, ""));
});
