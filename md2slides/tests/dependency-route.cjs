// Lifecycle/parser tests stub dependencies; integration tests load real local files.
exports.isStubbedDependency = value => {
  const url = new URL(value);
  return url.hostname !== '127.0.0.1' ||
    /\/assets\/js\/vendor\/(?:katex|mermaid|highlight|html2canvas|jspdf)\//.test(url.pathname);
};
