export function renderSiteNavigation(prefix = "") {
  return `      <nav class="main-nav" aria-label="Primary navigation">
        <a class="nav-primary-link" href="${prefix}clair/">CLAIR research</a>
        <a class="nav-primary-link" href="${prefix}services.html">Engineering services</a>
        <details class="nav-menu">
          <summary>Tools &amp; components</summary>
          <div class="nav-menu-list">
            <a href="${prefix}tools.html">Engineering tools <span>Design a chip, analyze a signal, or manage a project</span></a>
            <a href="${prefix}products.html">Research components <span>Find chips, fittings, tubing, and flow controls</span></a>
          </div>
        </details>
        <a class="nav-primary-link" href="${prefix}about.html">About the team</a>
      </nav>`;
}
