/**
 * Angola – 21 provinces (Lei 14/24) + municipalities for selects / directory.
 * Municipal lists: classic seats + known post-2025 names where available.
 * Incomplete new-municipality lists can be extended later without schema changes.
 */
window.ACHADOS_GEO = {
  provinces: [
    'Bengo', 'Benguela', 'Bié', 'Cabinda', 'Cuando', 'Cubango',
    'Cuanza Norte', 'Cuanza Sul', 'Cunene', 'Huambo', 'Huíla',
    'Icolo e Bengo', 'Luanda', 'Lunda Norte', 'Lunda Sul', 'Malanje',
    'Moxico', 'Moxico Leste', 'Namibe', 'Uíge', 'Zaire'
  ],
  municipalities: {
    'Bengo': ['Ambriz', 'Bula Atumba', 'Dande', 'Dembos', 'Nambuangongo', 'Pango Aluquém', 'Caxito'],
    'Benguela': ['Balombo', 'Baía Farta', 'Benguela', 'Bocoio', 'Caimbambo', 'Catumbela', 'Chongorói', 'Cubal', 'Ganda', 'Lobito'],
    'Bié': ['Andulo', 'Camacupa', 'Catabola', 'Chinguar', 'Chitembo', 'Cuemba', 'Cunhinga', 'Cuíto', "N'Harea"],
    'Cabinda': ['Belize', 'Buco-Zau', 'Cabinda', 'Cacongo'],
    'Cuando': ['Calai', 'Cuangar', 'Cuchi', 'Cuito Cuanavale', 'Dirico', 'Mavinga', 'Nancova', 'Rivungo'],
    'Cubango': ['Menongue', 'Cuchi', 'Cuito Cuanavale', 'Cuangar', 'Dirico', 'Mavinga', 'Nancova', 'Calai', 'Rivungo'],
    'Cuanza Norte': ['Ambaca', 'Banga', 'Bolongongo', 'Cambambe', 'Cazengo', 'Golungo Alto', 'Gonguembo', 'Lucala', 'Quiculungo', 'Samba Cajú', "N'dalatando"],
    'Cuanza Sul': ['Amboim', 'Cassongue', 'Cela', 'Conda', 'Ebo', 'Libolo', 'Mussende', 'Porto Amboim', 'Quibala', 'Quilenda', 'Seles', 'Sumbe', 'Waku Kungo'],
    'Cunene': ['Cahama', 'Cuanhama', 'Curoca', 'Cuvelai', 'Namacunde', 'Ombadja', 'Ondjiva'],
    'Huambo': ['Bailundo', 'Caála', 'Catchiungo', 'Ekunha', 'Huambo', 'Londuimbali', 'Longonjo', 'Mungo', 'Tchicala-Tcholoanga', 'Tchindjenje', 'Ucuma'],
    'Huíla': ['Caconda', 'Cacula', 'Caluquembe', 'Chiange', 'Chibia', 'Chicomba', 'Chipindo', 'Cuvango', 'Humpata', 'Jamba', 'Lubango', 'Matala', 'Quilengues', 'Quipungo'],
    'Icolo e Bengo': ['Catete', 'Bom Jesus', 'Cabiri', 'Caculo Cahango', 'Calomboloca', 'Cassoneca', 'Ícolo'],
    'Luanda': ['Belas', 'Cacuaco', 'Cazenga', 'Ícolo e Bengo', 'Luanda', 'Kilamba Kiaxi', 'Quiçama', 'Talatona', 'Viana', 'Rangel', 'Sambizanga', 'Maianga', 'Ingombota', 'Samba', 'Neves Bendinha', 'Mussulo'],
    'Lunda Norte': ['Cambulo', 'Capenda-Camulemba', 'Caungula', 'Chitato', 'Cuango', 'Cuilo', 'Lóvua', 'Lubalo', 'Lucapa', 'Xá-Muteba', 'Dundo'],
    'Lunda Sul': ['Cacolo', 'Dala', 'Muconda', 'Saurimo'],
    'Malanje': ['Cacuso', 'Calandula', 'Cambundi-Catembo', 'Cangandala', 'Caombo', 'Cuaba Nzogo', 'Cunda-Dia-Baze', 'Luquembo', 'Malanje', 'Marimba', 'Massango', 'Mucari', 'Quela', 'Quirima'],
    'Moxico': ['Alto Zambeze', 'Bundas', 'Camanongue', 'Léua', 'Luau', 'Luena', 'Luchazes', 'Cameia'],
    'Moxico Leste': ['Cazombo', 'Lumbala Nguimbo', 'Alto Zambeze', 'Bundas', 'Luau'],
    'Namibe': ['Bibala', 'Camucuio', 'Moçâmedes', 'Tômbwa', 'Virei'],
    'Uíge': ['Alto Cauale', 'Ambuila', 'Bembe', 'Buengas', 'Bungo', 'Damba', 'Macocola', 'Mucaba', 'Negage', 'Puri', 'Quimbele', 'Quitexe', 'Sanza Pombo', 'Songo', 'Uíge', 'Zombo'],
    'Zaire': ['Cuimba', 'Mabanza Congo', "M'banza Congo", 'Nóqui', 'Nezeto', 'Soyo', 'Tomboco']
  },
  roleLabel(role) {
    const map = {
      nacional: 'Coordenador Nacional',
      provincial: 'Coordenador Provincial',
      municipal: 'Coordenador Municipal',
      agente: 'Agente de Cidadania'
    };
    return map[role] || 'Agente de Cidadania';
  }
};
