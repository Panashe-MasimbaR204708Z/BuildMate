# Smoke test: requests each route on a running server and prints status and size.
param([string]$Base = 'http://localhost:4321')
$ProgressPreference = 'SilentlyContinue'
$routes = '/', '/products', '/products?category=masonry', '/products/pine-stud-2x4-8ft', '/products/nope', '/cart', '/colours', '/contact', '/credits'
foreach ($u in $routes) {
  $out = curl.exe -s -o NUL -w "%{http_code} %{size_download}" "$Base$u"
  "$u -> $out"
}
