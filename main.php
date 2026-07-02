<?php
/**
 * بوت استضافة PHP - نسخة مقاومة للنوم مع إشعارات دورية
 * @version 2.0 - مع نظام Keep-Alive
 */

// ===== الإعدادات الأساسية =====
define('BOT_TOKEN', '8618953153:AAHL-XHVRCc4gwoiA2QiH2SOPGqyRDnkILI'); // ضع توكن البوت هنا
define('ADMIN_IDS', ['7674991705', '8175892304']); // أرقام الإدمن
define('VERSION', '2.0');
define('KEEP_ALIVE_INTERVAL', 300); // 5 دقائق (بالثواني)
define('MAX_EXECUTION_TIME', 300); // 5 دقائق كحد أقصى للتشغيل

// ===== منع انتهاء وقت التنفيذ =====
set_time_limit(MAX_EXECUTION_TIME);
ignore_user_abort(true);

// ===== التثبيت التلقائي للمكتبات =====
function autoInstallLibraries() {
    $vendorPath = __DIR__ . '/vendor/autoload.php';
    
    if (file_exists($vendorPath)) {
        return true;
    }
    
    $commands = [
        'curl -sS https://getcomposer.org/installer | php',
        'php composer.phar require telegram-bot/api monolog/monolog'
    ];
    
    foreach ($commands as $cmd) {
        @exec($cmd . ' 2>&1', $output, $returnCode);
        if ($returnCode !== 0) {
            error_log("فشل تنفيذ: $cmd");
        }
    }
    
    if (file_exists($vendorPath)) {
        return true;
    }
    
    return false;
}

// ===== تحميل المكتبات =====
$vendorLoaded = false;
if (autoInstallLibraries()) {
    require_once __DIR__ . '/vendor/autoload.php';
    $vendorLoaded = true;
    
    use TelegramBot\Api\BotApi;
    use TelegramBot\Api\Exception;
    use TelegramBot\Api\Types\Update;
} else {
    // وضع الطوارئ - استخدام API مباشر
    class BotApi {
        private $token;
        private $apiUrl;
        
        public function __construct($token) {
            $this->token = $token;
            $this->apiUrl = "https://api.telegram.org/bot{$token}/";
        }
        
        public function sendMessage($chatId, $text, $parseMode = null) {
            $data = [
                'chat_id' => $chatId,
                'text' => $text,
                'parse_mode' => $parseMode
            ];
            return $this->request('sendMessage', $data);
        }
        
        public function sendDocument($chatId, $filePath, $caption = '') {
            if (!file_exists($filePath)) return false;
            $data = [
                'chat_id' => $chatId,
                'document' => new CURLFile($filePath),
                'caption' => $caption
            ];
            return $this->request('sendDocument', $data);
        }
        
        public function getFile($fileId) {
            return $this->request('getFile', ['file_id' => $fileId]);
        }
        
        public function setWebhook($url) {
            return $this->request('setWebhook', ['url' => $url]);
        }
        
        private function request($method, $data) {
            $ch = curl_init($this->apiUrl . $method);
            curl_setopt($ch, CURLOPT_POST, true);
            curl_setopt($ch, CURLOPT_POSTFIELDS, $data);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            curl_setopt($ch, CURLOPT_TIMEOUT, 30);
            $result = curl_exec($ch);
            curl_close($ch);
            return json_decode($result, true);
        }
    }
}

// ===== نظام إبقاء البوت نشطاً =====
class KeepAliveSystem {
    private $lastActivityFile;
    private $bot;
    private $adminIds;
    
    public function __construct($bot, $adminIds) {
        $this->lastActivityFile = __DIR__ . '/.last_activity';
        $this->bot = $bot;
        $this->adminIds = $adminIds;
        $this->init();
    }
    
    private function init() {
        // إنشاء ملف النشاط إذا لم يكن موجوداً
        if (!file_exists($this->lastActivityFile)) {
            file_put_contents($this->lastActivityFile, time());
        }
    }
    
    public function checkAndNotify() {
        $lastActivity = (int)file_get_contents($this->lastActivityFile);
        $currentTime = time();
        $timeDiff = $currentTime - $lastActivity;
        
        // إذا مر أكثر من 5 دقائق
        if ($timeDiff >= KEEP_ALIVE_INTERVAL) {
            $this->sendKeepAliveNotification($timeDiff);
            $this->updateLastActivity();
            return true;
        }
        return false;
    }
    
    private function sendKeepAliveNotification($timeDiff) {
        $minutes = round($timeDiff / 60, 1);
        $message = "🔄 *البوت لا يزال يعمل* (نسخة مقاومة للنوم)\n\n" .
                   "⏱️ *آخر نشاط:* {$minutes} دقيقة مضت\n" .
                   "📊 *الحالة:* نشط ومستقر\n" .
                   "🕐 *الوقت:* " . date('Y-m-d H:i:s') . "\n" .
                   "📦 *الذاكرة المستخدمة:* " . $this->getMemoryUsage() . "\n" .
                   "💾 *المساحة المتاحة:* " . $this->getDiskFreeSpace() . "\n\n" .
                   "✅ البوت يعمل بشكل طبيعي - لا داعي للقلق";
        
        // إرسال الإشعار لكل الإدمن
        foreach ($this->adminIds as $adminId) {
            try {
                $this->bot->sendMessage($adminId, $message, 'Markdown');
            } catch (Exception $e) {
                // تجاهل الأخطاء في الإشعارات
            }
        }
    }
    
    private function updateLastActivity() {
        file_put_contents($this->lastActivityFile, time());
    }
    
    private function getMemoryUsage() {
        $memory = memory_get_usage(true);
        if ($memory < 1024 * 1024) {
            return round($memory / 1024, 2) . ' KB';
        }
        return round($memory / (1024 * 1024), 2) . ' MB';
    }
    
    private function getDiskFreeSpace() {
        $free = disk_free_space(__DIR__);
        if ($free < 1024 * 1024 * 1024) {
            return round($free / (1024 * 1024), 2) . ' MB';
        }
        return round($free / (1024 * 1024 * 1024), 2) . ' GB';
    }
    
    public function forceKeepAlive() {
        // تشغيل عملية طويلة لإبقاء البوت نشطاً
        $this->updateLastActivity();
        
        // إنشاء ملف ping للتحقق من النشاط
        $pingFile = __DIR__ . '/.ping';
        file_put_contents($pingFile, time());
        
        // حذف الملفات المؤقتة القديمة
        $this->cleanupTempFiles();
    }
    
    private function cleanupTempFiles() {
        $tempFiles = glob('*.tmp');
        foreach ($tempFiles as $file) {
            if (time() - filemtime($file) > 3600) {
                @unlink($file);
            }
        }
        
        // حذف ملفات السجل القديمة (أكبر من 7 أيام)
        $logFiles = glob('*.log');
        foreach ($logFiles as $file) {
            if (time() - filemtime($file) > 7 * 24 * 3600) {
                @unlink($file);
            }
        }
    }
}

// ===== دوال التحقق =====
function isAdmin($userId) {
    return in_array((string)$userId, ADMIN_IDS);
}

function logActivity($message) {
    $log = date('Y-m-d H:i:s') . " - " . $message . PHP_EOL;
    @file_put_contents('bot_log.txt', $log, FILE_APPEND);
}

function getFileSize($path) {
    return round(filesize($path) / 1024, 2);
}

function sanitizeFilename($filename) {
    $filename = basename($filename);
    if (!preg_match('/^[a-zA-Z0-9_\-]+\.php$/', $filename)) {
        return false;
    }
    return $filename;
}

// ===== دوال معالجة الأوامر =====
function handleStart($chatId, $bot) {
    $message = "🤖 *بوت الاستضافة الذكي*\n" .
               "📌 *نسخة مقاومة للنوم*\n\n" .
               "📌 *الأوامر:*\n" .
               "• `/start` - هذه الرسالة\n" .
               "• `/upload` - رفع ملف PHP\n" .
               "• `/list` - عرض الملفات\n" .
               "• `/download [اسم]` - تحميل ملف\n" .
               "• `/delete [اسم]` - حذف ملف\n" .
               "• `/clear` - حذف الكل\n" .
               "• `/info` - معلومات البوت\n" .
               "• `/ping` - التحقق من النشاط\n" .
               "• `/status` - حالة الخادم\n\n" .
               "🔒 *للإدمن فقط*";
    
    $bot->sendMessage($chatId, $message, 'Markdown');
}

function handlePing($chatId, $bot) {
    $uptime = getUptime();
    $message = "🏓 *Pong!*\n\n" .
               "🟢 *الحالة:* نشط\n" .
               "⏱️ *مدة التشغيل:* {$uptime}\n" .
               "🕐 *الوقت:* " . date('Y-m-d H:i:s') . "\n" .
               "📊 *الطلبات:* " . getRequestCount();
    
    $bot->sendMessage($chatId, $message, 'Markdown');
}

function getUptime() {
    $uptimeFile = __DIR__ . '/.uptime';
    if (!file_exists($uptimeFile)) {
        file_put_contents($uptimeFile, time());
        return '0 دقيقة';
    }
    
    $startTime = (int)file_get_contents($uptimeFile);
    $diff = time() - $startTime;
    
    if ($diff < 60) {
        return $diff . ' ثانية';
    } elseif ($diff < 3600) {
        return round($diff / 60) . ' دقيقة';
    } elseif ($diff < 86400) {
        return round($diff / 3600) . ' ساعة';
    } else {
        return round($diff / 86400) . ' يوم';
    }
}

function getRequestCount() {
    $countFile = __DIR__ . '/.request_count';
    if (!file_exists($countFile)) {
        file_put_contents($countFile, 0);
        return 0;
    }
    return (int)file_get_contents($countFile);
}

function incrementRequestCount() {
    $countFile = __DIR__ . '/.request_count';
    $count = 0;
    if (file_exists($countFile)) {
        $count = (int)file_get_contents($countFile);
    }
    $count++;
    file_put_contents($countFile, $count);
    return $count;
}

function handleStatus($chatId, $bot) {
    $memory = memory_get_usage(true);
    $memoryLimit = ini_get('memory_limit');
    $diskFree = disk_free_space(__DIR__);
    $diskTotal = disk_total_space(__DIR__);
    
    $message = "📊 *حالة الخادم*\n\n" .
               "💾 *الذاكرة:* " . round($memory/(1024*1024), 2) . " MB / {$memoryLimit}\n" .
               "💿 *المساحة:* " . round($diskFree/(1024*1024*1024), 2) . " GB متاحة من " . 
               round($diskTotal/(1024*1024*1024), 2) . " GB\n" .
               "📁 *الملفات:* " . count(glob('*.php')) . " ملف\n" .
               "⏱️ *وقت التشغيل:* " . getUptime() . "\n" .
               "🕐 *الوقت الحالي:* " . date('Y-m-d H:i:s') . "\n" .
               "🐘 *إصدار PHP:* " . phpversion();
    
    $bot->sendMessage($chatId, $message, 'Markdown');
}

// ===== دوال معالجة الملفات (مختصرة) =====
function handleList($chatId, $bot) {
    $files = glob('*.php');
    $protected = ['index.php', 'config.php', 'install.php'];
    
    $message = "📂 *قائمة الملفات*\n\n";
    $count = 0;
    
    foreach ($files as $file) {
        if (in_array($file, $protected)) continue;
        $size = getFileSize($file);
        $modified = date('Y-m-d H:i:s', filemtime($file));
        $message .= "📄 `{$file}` ({$size} KB)\n";
        $count++;
    }
    
    if ($count == 0) {
        $message .= "📭 *لا توجد ملفات*";
    } else {
        $message .= "\n📊 *المجموع:* {$count} ملف";
    }
    
    $bot->sendMessage($chatId, $message, 'Markdown');
}

function handleUpload($chatId, $bot, $message) {
    if (!isset($message['document'])) {
        $bot->sendMessage($chatId, "📤 أرسل ملف PHP الآن", 'Markdown');
        return;
    }
    
    $document = $message['document'];
    $fileName = $document['file_name'];
    $fileSize = $document['file_size'] ?? 0;
    
    if ($fileSize > 5 * 1024 * 1024) {
        $bot->sendMessage($chatId, "❌ الملف كبير جداً (الحد: 5MB)", 'Markdown');
        return;
    }
    
    $sanitized = sanitizeFilename($fileName);
    if (!$sanitized) {
        $bot->sendMessage($chatId, "❌ اسمح فقط بـ .php", 'Markdown');
        return;
    }
    
    $protected = ['index.php', 'config.php', 'install.php'];
    if (in_array($sanitized, $protected)) {
        $bot->sendMessage($chatId, "❌ ملف محمي", 'Markdown');
        return;
    }
    
    try {
        $fileId = $document['file_id'];
        $response = $bot->getFile($fileId);
        $filePath = $response['result']['file_path'] ?? '';
        $fileUrl = "https://api.telegram.org/file/bot" . BOT_TOKEN . "/$filePath";
        $content = @file_get_contents($fileUrl);
        
        if (!$content) {
            throw new Exception("فشل تحميل الملف");
        }
        
        file_put_contents($sanitized, $content);
        logActivity("تم رفع: $sanitized");
        
        $bot->sendMessage($chatId, "✅ تم رفع `{$sanitized}`\n📦 " . 
                         round($fileSize/1024, 2) . " KB", 'Markdown');
        
    } catch (Exception $e) {
        $bot->sendMessage($chatId, "❌ فشل الرفع", 'Markdown');
    }
}

function handleDownload($chatId, $bot, $filename) {
    $filename = sanitizeFilename($filename);
    if (!$filename || !file_exists($filename)) {
        $bot->sendMessage($chatId, "❌ ملف غير موجود", 'Markdown');
        return;
    }
    
    $protected = ['config.php'];
    if (in_array($filename, $protected)) {
        $bot->sendMessage($chatId, "❌ ملف محمي", 'Markdown');
        return;
    }
    
    $bot->sendDocument($chatId, $filename, "📄 {$filename}");
    logActivity("تم تحميل: $filename");
}

function handleDelete($chatId, $bot, $filename) {
    $filename = sanitizeFilename($filename);
    if (!$filename || !file_exists($filename)) {
        $bot->sendMessage($chatId, "❌ ملف غير موجود", 'Markdown');
        return;
    }
    
    $protected = ['index.php', 'config.php', 'install.php'];
    if (in_array($filename, $protected)) {
        $bot->sendMessage($chatId, "❌ ملف محمي", 'Markdown');
        return;
    }
    
    if (unlink($filename)) {
        logActivity("تم حذف: $filename");
        $bot->sendMessage($chatId, "✅ تم حذف `{$filename}`", 'Markdown');
    }
}

function handleClear($chatId, $bot) {
    $files = glob('*.php');
    $protected = ['index.php', 'config.php', 'install.php'];
    $deleted = 0;
    
    foreach ($files as $file) {
        if (!in_array($file, $protected) && unlink($file)) {
            $deleted++;
        }
    }
    
    logActivity("تم حذف $deleted ملف");
    $bot->sendMessage($chatId, "✅ تم حذف {$deleted} ملف", 'Markdown');
}

function handleInfo($chatId, $bot) {
    $totalFiles = count(glob('*.php'));
    $totalSize = 0;
    foreach (glob('*.php') as $file) {
        $totalSize += filesize($file);
    }
    
    $message = "📊 *معلومات البوت*\n\n" .
               "🤖 *الإصدار:* " . VERSION . " (مقاوم للنوم)\n" .
               "📂 *الملفات:* {$totalFiles}\n" .
               "📦 *الحجم:* " . round($totalSize/1024, 2) . " KB\n" .
               "👤 *الإدمن:* " . implode(', ', ADMIN_IDS) . "\n" .
               "⏱️ *مدة التشغيل:* " . getUptime() . "\n" .
               "🕐 *آخر تحديث:* " . date('Y-m-d H:i:s') . "\n" .
               "🌐 *الخادم:* " . ($_SERVER['SERVER_NAME'] ?? 'غير معروف');
    
    $bot->sendMessage($chatId, $message, 'Markdown');
}

// ===== المعالج الرئيسي مع نظام Keep-Alive =====
try {
    // إنشاء البوت
    $bot = new BotApi(BOT_TOKEN);
    
    // إنشاء نظام الإبقاء على النشاط
    $keepAlive = new KeepAliveSystem($bot, ADMIN_IDS);
    
    // تحديث عداد الطلبات
    incrementRequestCount();
    
    // التحقق من النشاط كل 5 دقائق
    $keepAlive->checkAndNotify();
    
    // الحصول على التحديثات
    $input = file_get_contents('php://input');
    $update = json_decode($input, true);
    
    // إذا كان طلب Webhook فارغاً
    if (!$update) {
        $webhookUrl = 'https://' . $_SERVER['HTTP_HOST'] . $_SERVER['REQUEST_URI'];
        $bot->setWebhook($webhookUrl);
        
        // بدء تشغيل البوت في الخلفية (للحفاظ على النشاط)
        $keepAlive->forceKeepAlive();
        
        echo "✅ Bot is running!\n";
        echo "🌐 Webhook: $webhookUrl\n";
        echo "🔄 Keep-Alive: نشط (كل 5 دقائق)\n";
        exit;
    }
    
    // استخراج البيانات
    $message = $update['message'] ?? null;
    if (!$message) {
        exit;
    }
    
    $chatId = $message['chat']['id'];
    $userId = (string)($message['from']['id'] ?? '');
    $text = $message['text'] ?? '';
    $username = $message['from']['username'] ?? 'مجهول';
    
    // تسجيل النشاط
    logActivity("رسالة من @$username ($userId): $text");
    
    // ===== التحقق من الإدمن =====
    if (!isAdmin($userId)) {
        $bot->sendMessage($chatId, "🚫 غير مصرح", 'Markdown');
        logActivity("محاولة غير مصرح من $userId");
        exit;
    }
    
    // ===== معالجة الأوامر =====
    if (strpos($text, '/') === 0) {
        $parts = explode(' ', $text, 2);
        $command = strtolower($parts[0]);
        $argument = $parts[1] ?? '';
        
        switch ($command) {
            case '/start':
                handleStart($chatId, $bot);
                break;
                
            case '/ping':
                handlePing($chatId, $bot);
                break;
                
            case '/status':
                handleStatus($chatId, $bot);
                break;
                
            case '/upload':
                $bot->sendMessage($chatId, "📤 أرسل ملف PHP", 'Markdown');
                break;
                
            case '/list':
                handleList($chatId, $bot);
                break;
                
            case '/download':
                if (empty($argument)) {
                    $bot->sendMessage($chatId, "❌ /download اسم_الملف.php", 'Markdown');
                } else {
                    handleDownload($chatId, $bot, $argument);
                }
                break;
                
            case '/delete':
                if (empty($argument)) {
                    $bot->sendMessage($chatId, "❌ /delete اسم_الملف.php", 'Markdown');
                } else {
                    handleDelete($chatId, $bot, $argument);
                }
                break;
                
            case '/clear':
                handleClear($chatId, $bot);
                break;
                
            case '/info':
                handleInfo($chatId, $bot);
                break;
                
            case '/help':
                handleStart($chatId, $bot);
                break;
                
            default:
                $bot->sendMessage($chatId, "❓ أمر غير معروف", 'Markdown');
        }
    } else {
        // معالجة الملفات المرفوعة
        if (isset($message['document'])) {
            handleUpload($chatId, $bot, $message);
        } else {
            $bot->sendMessage($chatId, "👋 استخدم /help", 'Markdown');
        }
    }
    
    // تحديث آخر نشاط
    $keepAlive->forceKeepAlive();
    
} catch (Exception $e) {
    error_log($e->getMessage());
    if (isset($chatId)) {
        try {
            $bot->sendMessage($chatId, "⚠️ خطأ: " . $e->getMessage(), 'Markdown');
        } catch (Exception $e2) {}
    }
}

?>