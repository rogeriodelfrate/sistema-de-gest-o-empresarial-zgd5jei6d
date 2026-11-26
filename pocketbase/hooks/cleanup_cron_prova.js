// Limpeza one-shot: desregistra o cron de teste fantasma prova_leitura_user_id_message
// (o arquivo dele já não existe no repositório, mas o registro sobreviveu no scheduler).
// Este arquivo será removido logo após o deploy que executa este cronRemove.
cronRemove('prova_leitura_user_id_message')
