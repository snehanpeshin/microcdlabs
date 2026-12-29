(function(root) {
  'use strict';
  function endpointURL(value) {
    return root.location?.protocol === 'https:' && value === root.location.origin + '/api/enquiries' ? value : '';
  }
  async function deliver(endpoint, payload, fetcher = fetch, form = 'consultation') {
    if (!endpointURL(endpoint) || !['consultation','quote'].includes(form)) throw new Error('Please use email instead.');
    const body = new URLSearchParams({'form-name': form});
    for (const key of ['website','name','email','organization','projectType','description','context','developmentStage','nextStep','consultationSource']) {
      if (payload[key] != null) body.set(key, payload[key]);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetcher(endpoint, {method:'POST', credentials:'omit', redirect:'error',
        headers:{'Content-Type':'application/x-www-form-urlencoded'}, body:body.toString(), signal:controller.signal});
      const result = response.ok ? await response.json().catch(() => null) : null;
      if (result?.accepted !== true || !result.id) {
        const error = new Error('Submission could not be confirmed. Please contact info@microcdlabs.com before retrying.');
        error.status = response.status;
        throw error;
      }
      return result;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('Confirmation timed out. Contact info@microcdlabs.com before retrying.');
      throw error;
    } finally { clearTimeout(timer); }
  }
  function consultationSource(referrer, origin) {
    if (!referrer) return 'direct';
    try {
      const url = new URL(referrer);
      if (url.origin !== origin) return 'external';
      const path = url.pathname.replace(/\/index\.html$/, '/').replace(/\.html$/, '').replace(/\/+$/, '') || '/';
      if (path === '/') return 'home';
      if (['/channel-junction-review', '/services', '/microfluidic-consulting', '/diagnostic-cartridge-design', '/engineering-prototyping'].includes(path)) return 'services';
      if (path === '/products' || path === '/kits' || path.startsWith('/catalog/') || path.startsWith('/microfluidic-')) return 'components';
      if (path === '/clair' || path.startsWith('/clair/')) return 'clair';
      if (['/tools', '/modeler', '/analyzer', '/motor-controller', '/diagnostics', '/platform'].some(page => path === page || path.startsWith(page + '/'))) return 'tools';
      if (path === '/labops') return 'labops';
    } catch { /* unrecognized source */ }
    return 'other';
  }
  root.MicroCDInquiryDelivery = {endpointURL, deliver, consultationSource};
})(typeof window === 'undefined' ? globalThis : window);
