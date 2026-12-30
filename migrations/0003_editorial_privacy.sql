-- Correct editorial attribution in the existing Salinas records.
-- This is not a transfer update: preserve all IDs, dates, states and source URLs.
UPDATE player_events
SET payload=json_set(payload, '$.note', 'La cuenta oficial de Cruzados en Instagram anunció la contratación de Francisco Salinas Concha para 2027. Llega desde Coquimbo Unido a préstamo por un año, con opción de compra. Anuncio revisado mediante evidencia visual; acceso directo a la publicación no comprobado.')
WHERE id='edit-54115b69333f310339d560a73e38d818' AND player_id='salinas' AND occurred_at='2026-12-30T16:16:03Z';
UPDATE players
SET payload=json_set(payload, '$.note', 'La cuenta oficial de Cruzados en Instagram anunció la contratación de Francisco Salinas Concha para 2027. Llega desde Coquimbo Unido a préstamo por un año, con opción de compra. Anuncio revisado mediante evidencia visual; acceso directo a la publicación no comprobado.')
WHERE id='salinas' AND status='oficial' AND updated_at='2026-12-30T16:16:03Z';
UPDATE news
SET payload=json_set(payload, '$.summary', 'Según el anuncio de la cuenta oficial de Cruzados en Instagram, el lateral chileno llega desde Coquimbo Unido para la temporada 2027, a préstamo por un año con opción de compra. Anuncio revisado mediante evidencia visual; acceso directo a la publicación no comprobado. Hora registrada: observación editorial; hora exacta de publicación no comprobada.')
WHERE id='editorial-5930efec9481d2387ffaeb58f6b51791' AND origin='editorial' AND published_at='2026-12-30T16:16:03Z';
