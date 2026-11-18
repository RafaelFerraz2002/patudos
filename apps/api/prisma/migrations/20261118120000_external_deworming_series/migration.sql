-- External deworming is one series per product (#47, decision 28): a leishmaniasis collar and a
-- monthly pipette no longer close each other. Recomputes seriesKey of existing entries as
-- healthSeriesKey (packages/shared) does: NFD, combining marks removed, lower case, runs of
-- whitespace collapsed to one space, trimmed. Dates and reminder marks are untouched, so an entry
-- that becomes pending again keeps its reminders.
UPDATE "HealthEntry"
SET "seriesKey" = btrim(
  regexp_replace(
    lower(regexp_replace(normalize(title, NFD), '[̀-ͯ]', '', 'g')),
    '\s+', ' ', 'g'
  )
)
WHERE type = 'DEWORMING_EXTERNAL' AND title IS NOT NULL;
