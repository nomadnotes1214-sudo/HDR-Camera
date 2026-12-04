$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$assets = @(
  "index.html",
  "script.js",
  "style.css",
  "manifest.json",
  "service-worker.js",
  "icon.svg",
  "icon-192.png",
  "icon-512.png"
)
$contentTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".js"   = "text/javascript; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".json" = "application/manifest+json"
  ".svg"  = "image/svg+xml"
  ".png"  = "image/png"
}
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:8765/")

try {
  $listener.Start()
  Write-Host "Basit HDR Camera is running at http://localhost:8765/"
  Write-Host "Keep this window open. Press Ctrl+C to stop the server."

  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $relativePath = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath.TrimStart("/"))
    if ([string]::IsNullOrWhiteSpace($relativePath)) {
      $relativePath = "index.html"
    }

    if ($context.Request.HttpMethod -ne "GET" -or $assets -notcontains $relativePath) {
      $context.Response.StatusCode = 404
      $context.Response.Close()
      continue
    }

    $filePath = Join-Path $root $relativePath
    if (-not (Test-Path -LiteralPath $filePath -PathType Leaf)) {
      $context.Response.StatusCode = 404
      $context.Response.Close()
      continue
    }

    $extension = [IO.Path]::GetExtension($filePath).ToLowerInvariant()
    $context.Response.ContentType = $contentTypes[$extension]
    $bytes = [IO.File]::ReadAllBytes($filePath)
    $context.Response.ContentLength64 = $bytes.Length
    $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $context.Response.Close()
  }
} finally {
  if ($listener.IsListening) {
    $listener.Stop()
  }
  $listener.Close()
}
