# The local database: Postgres 16 + PostGIS, plus pgvector (Jarak's meaning
# vectors, docs/RAG.md). Supabase ships pgvector; this image does not.
# The image is Debian 11, whose PostgreSQL packages moved to the archive server.
FROM postgis/postgis:16-3.4
RUN sed -i 's#http://apt.postgresql.org/pub/repos/apt#http://apt-archive.postgresql.org/pub/repos/apt#' \
        /etc/apt/sources.list.d/pgdg.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends postgresql-16-pgvector \
    && rm -rf /var/lib/apt/lists/*
