// Fantasma de rodada anterior: arquivo remoto sobreviveu no backend via deploy
// overlay. Sobrescrevemos com cronRemove e este arquivo é apagado em rodada
// futura quando o Skip Cloud passar a propagar deleções de arquivos.
cronRemove('prova_leitura_user_id_message')
