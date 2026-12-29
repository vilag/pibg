FROM php:8.2-apache

# poppler-utils: pdftotext, usado en panelc/ajax/predicaciones.php
# libzip-dev:    ZipArchive, usado para leer .docx
RUN apt-get update \
    && apt-get install -y --no-install-recommends poppler-utils libzip-dev \
    && docker-php-ext-install -j"$(nproc)" mysqli zip bcmath \
    && a2enmod headers expires deflate rewrite \
    && rm -rf /var/lib/apt/lists/*

COPY php.ini /usr/local/etc/php/conf.d/zz-pibg.ini
COPY apache.conf /etc/apache2/conf-available/pibg.conf
RUN a2enconf pibg
