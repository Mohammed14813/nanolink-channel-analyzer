FROM php:8.2-cli

# تثبيت إضافات curl الهامة لعمل البوت بشكل مستقر
RUN apt-get update && apt-get install -y \
    libcurl4-openssl-dev \
    pkg-config \
    ssl-cert \
    && docker-php-ext-install curl

WORKDIR /app
COPY . /app

# تشغيل ملف البوت الرئيسي مباشرة
CMD ["php", "main.php"]
