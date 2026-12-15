// CloudFront function, viewer request, runtime 2.0. CloudFront's JavaScript is older than Node's: no destructured parameters.
// After a change, run it with `aws cloudfront test-function`. Pages are directories: /about/ is stored as /about/index.html.
function handler(event) {
  const request = event.request;
  const uri = request.uri;
  if (uri.endsWith("/")) {
    request.uri = uri + "index.html";
    return request;
  }
  if (uri.split("/").pop().includes(".")) return request;

  // /about?lens=thinker goes to /about/?lens=thinker. Leading slashes collapse, so "//other.site" can't leave this one.
  const query = [];
  for (const name in request.querystring) {
    const entry = request.querystring[name];
    (entry.multiValue || [entry]).forEach(function (v) {
      query.push(v.value === "" ? name : name + "=" + v.value);
    });
  }
  return {
    statusCode: 301,
    statusDescription: "Moved Permanently",
    headers: { location: { value: uri.replace(/^[\/\\]+/, "/") + "/" + (query.length ? "?" + query.join("&") : "") } },
  };
}
