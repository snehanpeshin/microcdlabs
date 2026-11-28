const stepDuration = 1600;

function initializeFlow(flow) {
  const steps = [...flow.querySelectorAll("li")];
  const controls = flow.querySelector(".flow-controls");
  const toggle = flow.querySelector("[data-flow-toggle]");
  const replay = flow.querySelector("[data-flow-replay]");
  let step = -1;
  let timer;
  let playing = false;

  function setPlaying(value) {
    playing = value;
    flow.dataset.playing = String(value);
    toggle.textContent = value ? "Pause" : step < 0 || step === steps.length - 1 ? "Play" : "Resume";
  }

  function stop() {
    window.clearTimeout(timer);
    setPlaying(false);
  }

  function advance() {
    steps[step]?.classList.remove("is-current");
    step += 1;
    steps[step].classList.add("is-current");
    if (step === steps.length - 1) {
      timer = window.setTimeout(stop, stepDuration);
    } else {
      timer = window.setTimeout(advance, stepDuration);
    }
  }

  function play(restart = false) {
    window.clearTimeout(timer);
    if (restart || step < 0 || step === steps.length - 1) {
      steps[step]?.classList.remove("is-current");
      step = -1;
      setPlaying(true);
      advance();
    } else {
      setPlaying(true);
      timer = window.setTimeout(advance, stepDuration);
    }
  }

  toggle.addEventListener("click", () => playing ? stop() : play());
  replay.addEventListener("click", () => play(true));
  controls.hidden = false;

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  motion.addEventListener("change", event => {
    if (event.matches) stop();
  });
  if (motion.matches || !("IntersectionObserver" in window)) return;
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    if (step < 0 && !motion.matches) play();
  }, { threshold: .4 });
  observer.observe(flow);
}

for (const flow of document.querySelectorAll("[data-product-flow]")) initializeFlow(flow);
