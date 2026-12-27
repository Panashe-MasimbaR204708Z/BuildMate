# Exercises POST /api/contact: validation, honeypot, origin check, rate limit.
param([string]$Base = 'http://localhost:4321')

function Post($body, $origin = $null) {
  $file = New-TemporaryFile
  Set-Content -Path $file -Value $body -NoNewline -Encoding utf8
  $args = @('-s', '-w', ' [%{http_code}]', '-X', 'POST', "$Base/api/contact", '-H', 'Content-Type: application/json', '--data-binary', "@$file")
  if ($origin) { $args += @('-H', "Origin: $origin") }
  $out = curl.exe @args
  Remove-Item $file
  $out
}

$valid = '{"name":"Test Person","email":"test@example.com","topic":"Product question","message":"Does the pine stud come in 10 ft lengths?","website":""}'
"valid:        " + (Post $valid)
"invalid:      " + (Post '{"name":"A","email":"nope","topic":"x","message":"short"}')
"honeypot:     " + (Post '{"name":"Bot Name","email":"bot@example.com","topic":"Colour advice","message":"I am a bot filling everything","website":"http://spam"}')
"bad origin:   " + (Post $valid 'https://evil.example')
"not json:     " + (curl.exe -s -w ' [%{http_code}]' -X POST "$Base/api/contact" -H 'Content-Type: text/plain' --data 'x')
"bad json:     " + (Post '{oops')
for ($i = 1; $i -le 6; $i++) { "burst ${i}:      " + (Post $valid) }
