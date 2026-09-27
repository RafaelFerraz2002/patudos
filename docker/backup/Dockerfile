# Nightly pg_dump of the local-db profile (docker-compose.prod.yml). Same Postgres major as the
# database (pg_dump must not be older than the server) + the AWS CLI for the optional S3 copy.
FROM postgres:16-alpine
RUN apk add --no-cache aws-cli
COPY backup.sh /usr/local/bin/backup.sh
RUN chmod +x /usr/local/bin/backup.sh
ENTRYPOINT ["/usr/local/bin/backup.sh"]
CMD ["loop"]
