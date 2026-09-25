# PostgreSQL 16 + pgvector (official multi-arch image) + PostGIS 3 from the PGDG repo.
# Used by both the dev (docker-compose.yml) and test (docker-compose.test.yml) databases.
FROM pgvector/pgvector:pg16
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-16-postgis-3 postgresql-16-postgis-3-scripts \
 && rm -rf /var/lib/apt/lists/*
