import { binaryGLB, binarySTL, DEFAULT_STOCK, solidInputs } from "./solid-geometry.js";
import { downloadBlob, safeFilename, toast } from "../assets/scientific-ui.js?v=2.2.0-beta.1";

export function attachSolidWorkspace({ getProject, getSelection, selectFeature, changeStock, loadExample, onStlExport }) {
  const panel = document.querySelector("#solid-panel");
  const tab = document.querySelector('[aria-controls="solid-panel"]');
  const status = panel.querySelector("[data-solid-status]");
  const hint = panel.querySelector("[data-solid-hint]");
  const canvas = panel.querySelector("canvas");
  const download = panel.querySelector("[data-solid-download]");
  let view, viewPromise, worker, running = false, revision = 0;
  let latest, key, mesh, error, fitOnRebuild = true, lastProject, pendingDownload = false;

  function select() { view?.select(getSelection()); }

  function initView() {
    if (viewPromise) return;
    viewPromise = import("./solid-view.js").then(({ createSolidView }) => {
      view = createSolidView(canvas, selectFeature);
      if (mesh) { view.setMesh(mesh, true); select(); }
    }).catch(() => {
      hint.textContent = "The viewer could not start. The computed solid is available for STL export.";
      panel.querySelectorAll("[data-solid-camera], [data-solid-zoom]").forEach(button => button.disabled = true);
    });
  }
  function save(format = "stl") {
    if (!mesh) return;
    const name = safeFilename(getProject().name);
    if (format === "glb") {
      downloadBlob(`${name}-solid.glb`, new Blob([binaryGLB(mesh)], {type: "model/gltf-binary"}));
      toast("3D solid downloaded as GLB.");
      return;
    }
    downloadBlob(`${name}-solid-mm.stl`, new Blob([binarySTL(mesh)], { type: "model/stl" }));
    onStlExport?.();
    toast("3D solid downloaded in millimetres.");
  }
  function fail(message) {
    error = message;
    status.textContent = message;
    panel.setAttribute("aria-busy", "false");
    download.disabled = true;
    pendingDownload = false;
    mesh = null;
    view?.clear();
  }
  function start() {
    if (running || !latest?.features.length) return;
    try {
      if (!worker) {
        worker = new Worker(new URL("./solid-worker.js", import.meta.url), { type: "module" });
        worker.onmessage = ({ data }) => {
          running = false;
          if (data.revision !== revision) { start(); return; }
          if (data.error) { fail(data.error); return; }
          mesh = data.mesh;
          const size = mesh.stockSize.map(value => Number(value.toFixed(2))).join(" × ");
          status.textContent = `Stock ${size} mm · Solid volume ${Number(mesh.volume.toFixed(2)).toLocaleString()} mm³`;
          panel.setAttribute("aria-busy", "false");
          download.disabled = false;
          view?.setMesh(mesh, fitOnRebuild);
          fitOnRebuild = false;
          select();
          if (pendingDownload) { const format = pendingDownload; pendingDownload = false; save(format); }
        };
        worker.onerror = () => {
          worker.terminate();
          worker = null;
          running = false;
          fail("The 3D engine could not load. Retry the build after checking your connection.");
          panel.querySelector("[data-solid-retry]").hidden = false;
        };
      }
      running = true;
      worker.postMessage({ revision, input: latest });
    } catch {
      running = false;
      fail("This browser could not start the 3D worker.");
    }
  }
  function sync() {
    const visible = !panel.hidden;
    panel.closest(".canvas-area").classList.toggle("is-solid", visible);
    if (!visible) return;
    const project = getProject();
    const inputs = solidInputs(project);
    const nextKey = JSON.stringify([project.id, inputs]);
    for (const input of panel.querySelectorAll("[data-stock]")) {
      if (input.dataset.stock === "cornerSize") input.disabled = inputs.stock.cornerStyle === "square";
      if (document.activeElement !== input) input.value = inputs.stock[input.dataset.stock];
    }
    if (key === nextKey) { select(); return; }
    pendingDownload = false;
    key = nextKey;
    latest = inputs;
    revision++;
    error = null;
    mesh = null;
    download.disabled = true;
    view?.clear();
    fitOnRebuild ||= lastProject !== project.id;
    lastProject = project.id;
    panel.querySelector("[data-solid-retry]").hidden = true;
    panel.querySelector("[data-solid-example]").hidden = project.features.length > 0;
    if (!project.features.length) { fail("Load the example or add a component in 2D design."); return; }
    if (!inputs.features.length) { fail("Show a layer with features to build the solid."); return; }
    status.textContent = "Building the project solid…";
    panel.setAttribute("aria-busy", "true");
    initView();
    start();
  }

  new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
  panel.querySelector("[data-solid-example]").addEventListener("click", loadExample);
  panel.querySelector("[data-solid-retry]").addEventListener("click", () => { key = null; sync(); });
  download.addEventListener("click", save);
  for (const input of panel.querySelectorAll("[data-stock]")) input.addEventListener("change", () => {
    const k = input.dataset.stock;
    if (k === "cornerStyle") { changeStock(k, input.value); return; }
    const value = input.valueAsNumber;
    if (!(value > 0) || !Number.isFinite(value)) {
      input.value = getProject().stock?.[k] ?? DEFAULT_STOCK[k]; toast("Enter a positive dimension in millimetres.", "error"); return;
    }
    changeStock(k, value);
  });
  panel.querySelectorAll("[data-solid-camera]").forEach(button =>
    button.addEventListener("click", () => view?.orient(button.dataset.solidCamera)));
  panel.querySelectorAll("[data-solid-zoom]").forEach(button =>
    button.addEventListener("click", () => view?.zoom(Number(button.dataset.solidZoom))));
  function exportSolid(format = "stl") {
    tab.click();
    sync();
    if (mesh) save(format);
    else if (!error) pendingDownload = format;
    else toast(error, "error");
  }
  return { sync, exportSolid };
}
