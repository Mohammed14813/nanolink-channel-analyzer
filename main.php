<?php
// ========== الإعدادات الأساسية ==========
define('TOKEN', '8594344279:AAHqatLDCWB6Xmo8p-p-f9A6JiDfhO6n_2k');        // ضع التوكن الحقيقي
define('ADMINS', ['7674991705', '8175892304']); // أرقام الإدمن
define('KEEP_ALIVE_INTERVAL', 300);            // 5 دقائق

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

// ========== نظام Keep-Alive ==========
function updateActivity() {
    file_put_contents(__DIR__ . '/.last_activity', time());
}

function checkKeepAlive() {
    $last = @file_get_contents(__DIR__ . '/.last_activity');
    if (!$last) {
        updateActivity();
        return;
    }
    $diff = time() - (int)$last;
    if ($diff >= KEEP_ALIVE_INTERVAL) {
        foreach (ADMINS as $admin) {
            send($admin, "🔄 *البوت لا يزال يعمل* (مقاوم للنوم)\n⏱️ آخر نشاط: " . round($diff/60,1) . " دقيقة مضت\n✅ الحالة: مستقرة");
        }
        updateActivity();
    }
}

// ========== قراءة التحديث ==========
$update = json_decode(file_get_contents('php://input'), true);

// إذا لم يكن هناك تحديث (زيارة مباشرة للملف)
if (!$update) {
    // تعيين Webhook تلقائياً
    $webhookUrl = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on' ? 'https' : 'http') 
                  . '://' . $_SERVER['HTTP_HOST'] . $_SERVER['REQUEST_URI'];
    $result = bot('setWebhook', ['url' => $webhookUrl]);
    if ($result['ok']) {
        echo "✅ Webhook تم تعيينه بنجاح على: $webhookUrl\n";
        echo "🔄 البوت يعمل - Keep-Alive نشط\n";
    } else {
        echo "❌ فشل تعيين Webhook: " . ($result['description'] ?? 'خطأ غير معروف');
    }
    updateActivity();
    exit;
}

$message = $update['message'] ?? null;
if (!$message) exit;

$chat = $message['chat']['id'];
$user = (string)($message['from']['id'] ?? '');
$text = trim($message['text'] ?? '');
$doc = $message['document'] ?? null;

// تحديث النشاط عند كل طلب
updateActivity();

// التحقق من الإدمن
if (!isAdmin($user)) {
    send($chat, "🚫 غير مصرح");
    exit;
}

// ========== رفع الملف واستبداله ==========
if ($doc) {
    $name = basename($doc['file_name']);
    $size = $doc['file_size'] ?? 0;
    if ($size > 5 * 1024 * 1024) {
        send($chat, "❌ الحجم كبير (حد 5MB)");
        exit;
    }
    if (!preg_match('/\.php$/i', $name)) {
        send($chat, "❌ يُسمح فقط بـ .php");
        exit;
    }
    $file = bot('getFile', ['file_id' => $doc['file_id']]);
    $path = $file['result']['file_path'] ?? '';
    if (!$path) {
        send($chat, "❌ فشل جلب الملف");
        exit;
    }
    $url = "https://api.telegram.org/file/bot" . TOKEN . "/" . $path;
    $content = file_get_contents($url);
    if (!$content) {
        send($chat, "❌ فشل التحميل");
        exit;
    }
    // حذف القديم إذا وجد
    if (file_exists($name)) unlink($name);
    file_put_contents($name, $content);
    send($chat, "✅ تم رفع واستبدال `$name` (" . round($size/1024,2) . " KB)");
    exit;
}

// ========== الأوامر النصية ==========
if (strpos($text, '/') !== 0) {
    send($chat, "👋 استخدم /help");
    exit;
}

$parts = explode(' ', $text, 2);
$cmd = strtolower($parts[0]);
$arg = $parts[1] ?? '';

switch ($cmd) {
    case '/start':
    case '/help':
        send($chat, "🤖 *بوت رفع وتشغيل PHP*\n\n".
             "📌 `/upload` – أرسل ملف PHP (يحذف القديم تلقائياً)\n".
             "📌 `/list` – عرض الملفات\n".
             "📌 `/run filename.php` – تشغيل ملف عبر HTTP\n".
             "📌 `/delete filename.php` – حذف ملف\n".
             "📌 `/clear` – حذف الكل\n".
             "📌 `/ping` – التحقق من النشاط\n".
             "📌 `/status` – حالة الخادم\n".
             "📌 `/info` – معلومات البوت\n\n".
             "🔒 *مقاوم للنوم* – يرسل إشعارات دورية للإدمن");
        break;

    case '/ping':
        $uptime = getUptime();
        send($chat, "🏓 *Pong!*\n⏱️ مدة التشغيل: $uptime\n🕐 الوقت: " . date('Y-m-d H:i:s'));
        break;

    case '/status':
        $mem = round(memory_get_usage(true)/(1024*1024), 2);
        $files = count(glob('*.php'));
        send($chat, "📊 *الحالة*\n💾 الذاكرة: $mem MB\n📁 الملفات: $files\n⏱️ وقت التشغيل: " . getUptime());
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
            send($chat, "✅ تم تشغيل `$file` بنجاح\n📤 المخرجات: " . substr($output, 0, 200) . (strlen($output)>200 ? '...' : ''));
        } else {
            send($chat, "❌ فشل تشغيل الملف (كود $httpCode)");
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
        send($chat, "🤖 *معلومات البوت*\nالإصدار: 3.0 (مقاوم للنوم)\nالإدمن: " . implode(', ', ADMINS) . "\nالخادم: " . ($_SERVER['SERVER_NAME'] ?? 'غير معروف'));
        break;

    default:
        send($chat, "❓ أمر غير معروف");
}

// ========== دوال مساعدة ==========
function getUptime() {
    $file = __DIR__ . '/.uptime';
    if (!file_exists($file)) {
        file_put_contents($file, time());
        return '0 دقيقة';
    }
    $start = (int)file_get_contents($file);
    $diff = time() - $start;
    if ($diff < 60) return $diff . ' ثانية';
    if ($diff < 3600) return round($diff/60) . ' دقيقة';
    if ($diff < 86400) return round($diff/3600) . ' ساعة';
    return round($diff/86400) . ' يوم';
}

// تحديث وقت بدء التشغيل (مرة واحدة)
if (!file_exists(__DIR__ . '/.uptime')) {
    file_put_contents(__DIR__ . '/.uptime', time());
}

// تنفيذ Keep-Alive في نهاية كل طلب
checkKeepAlive();
updateActivity();
?>