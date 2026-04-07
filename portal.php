<?php
// SaqibBot portal (pair + session)
ini_set('display_errors', 0);
error_reporting(E_ALL);

$tokenFile = __DIR__ . '/github.txt';
$repoOwner = 'foraivelloging-cmd';
$repoName = 'saqibsbot';
$branch = 'main';
$filePath = 'index.json';
$apiBase = "https://api.github.com/repos/$repoOwner/$repoName/contents/$filePath";

function jsonResponse(array $data): void {
    header('Content-Type: application/json');
    echo json_encode($data);
    exit;
}

function callPairApi(string $number, int $timeout = 30): array {
    $url = 'https://proboy-pair.onrender.com/pair?number=' . urlencode($number);
    $ch = curl_init();
    curl_setopt_array($ch, [
        CURLOPT_URL => $url,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_USERAGENT => 'SaqibBot-Portal/1.0'
    ]);

    $response = curl_exec($ch);
    $curlErr = curl_error($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($response === false) {
        return ['error' => 'Pair API curl error: ' . ($curlErr ?: 'Unknown')];
    }

    $decoded = json_decode($response, true);
    if (!is_array($decoded)) {
        return ['error' => 'Pair API invalid JSON. HTTP ' . $httpCode];
    }

    return $decoded;
}

function githubRequest(string $url, string $token, string $method = 'GET', ?array $data = null): array {
    $ch = curl_init($url);
    $headers = [
        'User-Agent: PHP-SaqibBot',
        'Authorization: token ' . $token,
        'Accept: application/vnd.github.v3+json',
        'Content-Type: application/json'
    ];

    curl_setopt_array($ch, [
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_SSL_VERIFYPEER => true,
    ]);

    if ($data !== null) {
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data));
    }

    $response = curl_exec($ch);
    $curlErr = curl_error($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($response === false) {
        return ['code' => 0, 'body' => ['message' => 'cURL failed: ' . ($curlErr ?: 'Unknown')]];
    }

    $body = json_decode($response, true);
    if (!is_array($body)) {
        $body = ['raw' => $response];
    }

    return ['code' => $httpCode, 'body' => $body];
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['number'])) {
    $number = preg_replace('/[^0-9+]/', '', $_POST['number']);
    if (str_starts_with($number, '+')) {
        $number = substr($number, 1);
    }

    if (!preg_match('/^92\d{9,12}$/', $number)) {
        jsonResponse(['success' => false, 'error' => 'Number galat hai. Format: 923xxxxxxxxx']);
    }

    $result = callPairApi($number, 30);
    if (isset($result['code']) && $result['code'] !== '') {
        jsonResponse(['success' => true, 'code' => $result['code']]);
    }

    jsonResponse(['success' => false, 'error' => $result['error'] ?? 'Code nahi mil saka.']);
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['session_id'])) {
    $sessionId = trim($_POST['session_id']);

    if ($sessionId === '') {
        jsonResponse(['success' => false, 'error' => 'Session ID required']);
    }

    if (!file_exists($tokenFile)) {
        jsonResponse(['success' => false, 'error' => 'github.txt nahi mili!']);
    }

    $githubToken = trim(file_get_contents($tokenFile));
    if ($githubToken === '') {
        jsonResponse(['success' => false, 'error' => 'github.txt empty hai']);
    }

    $get = githubRequest($apiBase . '?ref=' . urlencode($branch), $githubToken, 'GET');

    $sha = null;
    $content = ['sessions' => [], 'connect' => true];

    if ($get['code'] === 200) {
        $sha = $get['body']['sha'] ?? null;
        $decoded = json_decode(base64_decode($get['body']['content'] ?? ''), true);
        if (is_array($decoded)) {
            $content = $decoded;
        }
    } elseif ($get['code'] !== 404) {
        jsonResponse([
            'success' => false,
            'error' => 'GitHub read error: ' . ($get['body']['message'] ?? 'Unknown')
        ]);
    }

    if (!isset($content['sessions']) || !is_array($content['sessions'])) {
        $content['sessions'] = [];
    }
    $content['connect'] = true;

    if (!in_array($sessionId, $content['sessions'], true)) {
        $content['sessions'][] = $sessionId;
    }

    $updateData = [
        'message' => 'Add session and connect bot',
        'content' => base64_encode(json_encode($content, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES)),
        'branch' => $branch,
    ];

    if ($sha) {
        $updateData['sha'] = $sha;
    }

    $put = githubRequest($apiBase, $githubToken, 'PUT', $updateData);

    if ($put['code'] === 200 || $put['code'] === 201) {
        jsonResponse(['success' => true, 'message' => '✅ Session Saved! Bot connecting...']);
    }

    jsonResponse([
        'success' => false,
        'error' => 'GitHub Error: ' . ($put['body']['message'] ?? 'Unknown')
    ]);
}
?>
