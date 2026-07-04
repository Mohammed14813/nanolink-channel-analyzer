FROM php:8.2-cli

WORKDIR /app

COPY main.php .

CMD ["php", "main.php"]