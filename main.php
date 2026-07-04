<?php
// ========== الإعدادات الأساسية ==========
define('TOKEN', '8618953153:AAHL-XHVRCc4gwoiA2QiH2SOPGqyRDnkILI');
define('ADMINS', ['7674991705', '8175892304']);

// ========== منع النوم ==========
set_time_limit(0);
ignore_user_abort(true);

// ========== دالة الاتصال بالبوت ==========
function bot($method, $data = []) {
    $url = "https://api.telegram.org/bot" . TOKEN . "/" . $method;
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, $data);
    $res = curl_exec($ch);
    curl_close($ch);
    return json_decode($res, true);
}

function isAdmin($id) {
    return in_array((string)$id, ADMINS);
}

function send($chat, $text, $mode = 'Markdown') {
    bot('sendMessage', ['chat_id' => $chat, 'text' => $text, 'parse_mode' => $mode]);
}

// ========== معالجة الأوامر ==========
function handleUpdate($update) {
    $message = $update['message'] ?? null;
    if (!$message) return;
    
    $chat = $message['chat']['id'];
    $user = (string)($message['from']['id'] ?? '');
    $text = trim($message['text'] ?? '');
    $doc = $message['document'] ?? null;
    
    if (!isAdmin($user)) {
        send($chat, "🚫 غير مصرح");
        return;
    }
    
    // ===== رفع الملف =====
    if ($doc) {
        $name = basename($doc['file_name']);
        $size = $doc['file_size'] ?? 0;
        if ($size > 5 * 1024 * 1024) {
            send($chat, "❌ الحجم كبير (حد 5MB)");
            return;
        }
        if (!preg_match('/\.php$/i', $name)) {
            send($chat, "❌ يُسمح فقط بـ .php");
            return;
        }
        $file = bot('getFile', ['file_id' => $doc['file_id']]);
        $path = $file['result']['file_path'] ?? '';
        if (!$path) {
            send($chat, "❌ فشل جلب الملف");
            return;
        }
        $url = "https://api.telegram.org/file/bot" . TOKEN . "/" . $path;
        $content = file_get_contents($url);
        if (!$content) {
            send($chat, "❌ فشل التحميل");
            return;
        }
        if (file_exists($name)) unlink($name);
        file_put_contents($name, $content);
        send($chat, "✅ تم رفع واستبدال `$name` (" . round($size/1024,2) . " KB)");
        return;
    }
    
    // ===== الأوامر النصية =====
    if (strpos($text, '/') !== 0) {
        send($chat, "👋 استخدم /help");
        return;
    }
    
    $parts = explode(' ', $text, 2);
    $cmd = strtolower($parts[0]);
    $arg = $parts[1] ?? '';
    
    switch ($cmd) {
        case '/start':
        case '/help':
            send($chat, "🤖 *بوت رفع وتشغيل PHP*\n\n".
                 "📌 `/upload` – أرسل ملف PHP (يحذف القديم)\n".
                 "📌 `/list` – عرض الملفات\n".
                 "📌 `/run filename.php` – تشغيل ملف\n".
                 "📌 `/delete filename.php` – حذف ملف\n".
                 "📌 `/clear` – حذف الكل\n".
                 "📌 `/ping` – التحقق من النشاط\n".
                 "📌 `/status` – حالة الخادم\n".
                 "📌 `/info` – معلومات البوت");
            break;
            
        case '/ping':
            send($chat, "🏓 *Pong!*\n🕐 الوقت: " . date('Y-m-d H:i:s'));
            break;
            
        case '/status':
            $mem = round(memory_get_usage(true)/(1024*1024), 2);
            $files = count(glob('*.php'));
            send($chat, "📊 *الحالة*\n💾 الذاكرة: $mem MB\n📁 الملفات: $files");
            break;
            
        case '/list':
            $files = glob('*.php');
            if (empty($files)) {
                send($chat, "📂 لا توجد ملفات");
                break;
            }
            $msg = "📂 *الملفات:*\n";
            foreach ($files as $f) {
                $s = round(filesize($f)/1024,2);
                $msg .= "• `$f` ($s KB)\n";
            }
            send($chat, $msg);
            break;
            
        case '/run':
            if (!$arg) {
                send($chat, "❌ /run اسم_الملف.php");
                break;
            }
            $file = basename($arg);
            if (!file_exists($file)) {
                send($chat, "❌ الملف غير موجود");
                break;
            }
            $protocol = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on') ? 'https' : 'http';
            $host = $_SERVER['HTTP_HOST'];
            $url = $protocol . '://' . $host . '/' . $file;
            $ch = curl_init();
            curl_setopt($ch, CURLOPT_URL, $url);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            curl_setopt($ch, CURLOPT_TIMEOUT, 10);
            $output = curl_exec($ch);
            $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            if ($httpCode == 200) {
                send($chat, "✅ تم تشغيل `$file`\n📤 " . substr($output, 0, 200));
            } else {
                send($chat, "❌ فشل التشغيل (كود $httpCode)");
            }
            break;
            
        case '/delete':
            if (!$arg) {
                send($chat, "❌ /delete اسم_الملف.php");
                break;
            }
            $file = basename($arg);
            if (!file_exists($file)) {
                send($chat, "❌ الملف غير موجود");
                break;
            }
            if (unlink($file)) {
                send($chat, "✅ تم حذف `$file`");
            } else {
                send($chat, "❌ فشل الحذف");
            }
            break;
            
        case '/clear':
            $files = glob('*.php');
            $count = 0;
            foreach ($files as $f) {
                if (unlink($f)) $count++;
            }
            send($chat, "✅ تم حذف $count ملف");
            break;
            
        case '/info':
            send($chat, "🤖 *معلومات البوت*\nالإصدار: 3.0 (مقاوم للنوم)\nالإدمن: " . implode(', ', ADMINS));
            break;
            
        default:
            send($chat, "❓ أمر غير معروف");
    }
}

// ========== تشغيل البوت بـ Polling (بدون Webhook) ==========
echo "✅ البوت يعمل الآن بطريقة Polling...\n";
echo "🔄 ينتظر الأوامر...\n\n";

$lastUpdateId = 0;
while (true) {
    $updates = bot('getUpdates', [
        'offset' => $lastUpdateId + 1,
        'timeout' => 30
    ]);
    
    if (isset($updates['result'])) {
        foreach ($updates['result'] as $update) {
            $lastUpdateId = $update['update_id'];
            handleUpdate($update);
        }
    }
    
    // انتظر ثانية قبل الطلب التالي (لتخفيف الضغط)
    sleep(1);
}
?>