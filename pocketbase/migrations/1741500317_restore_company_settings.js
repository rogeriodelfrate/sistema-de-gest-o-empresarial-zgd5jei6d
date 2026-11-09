migrate((app) => {
  const comp = app.findFirstRecordByFilter('company_settings', "id != ''")
  // Restaura slogan
  comp.set('slogan', 'Soluções em Engenharia e Segurança')
  app.save(comp)
})
