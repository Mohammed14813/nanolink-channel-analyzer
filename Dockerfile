# استخدم صورة PHP مع Apache
FROM php:8.2-apache

# نسخ كل الملفات إلى مجلد الخادم
COPY . /var/www/html/

# نجعل الملف الرئيسي هو main.php (بدلاً من index.php)
RUN echo "DirectoryIndex main.php index.php" > /etc/apache2/conf-available/docker-index.conf \
    && a2enconf docker-index

# تفعيل mod_rewrite (اختياري)
RUN a2enmod rewrite

# فتح المنفذ 80
EXPOSE 80

# (اختياري) تثبيت أدوات إضافية لو احتجتها
RUN apt-get update && apt-get install -y curl git unzip \
    && docker-php-ext-install pcntl

# بدء Apache في المقدمة
CMD ["apache2-foreground"]