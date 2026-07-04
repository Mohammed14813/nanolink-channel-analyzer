FROM php:8.2-cli

WORKDIR /app

COPY bot.php .

CMD ["php", "main.php"]