FROM php:8.2-cli

# تثبيت أداة Composer لتجهيز مكتبات مشروعك
COPY --from=composer:latest /usr/bin/composer /usr/bin/composer

WORKDIR /app
COPY . /app

# تثبيت المكتبات (مثل ملفات الـ vendor الخاصة بـ CakePHP المتوافقة مع ملف .gitignore)
RUN composer install --no-dev --optimize-autoloader

# الأمر الفعلي لتشغيل ملفك الرئيسي
CMD ["php", "main.php"]
