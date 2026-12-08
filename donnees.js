// Lecture et écriture des données du dashboard dans la base « noyau ».
// Aucune suppression ici. Les actions ne sont jamais exécutées par le dashboard :
// il enregistre seulement la décision de Maxime (validée ou refusée).

const pad = (n) => String(n).padStart(2, "0");
export const jourLocal = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function debutSemaine(d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const decalage = (x.getDay() + 6) % 7; // lundi = 0
  x.setDate(x.getDate() - decalage);
  return x;
}

async function lire(q) {
  const { data, error, count } = await q;
  if (error) throw new Error(error.message);
  return count ?? data;
}

// Construit le tableau à partir des données brutes (même forme, quelle que soit la source).
function assembler(b, aujourdhui) {
  return {
    nom: b.nom || null,
    actions: b.actions,
    missions: b.missions,
    journal: b.journal,
    atelier: {
      enCours: b.interventions.filter((i) => i.statut === "en_cours").length,
      aujourdhui: b.interventions.filter((i) => i.date === aujourdhui),
    },
    finances: { depense: Number(b.depense) || 0, budget: Number(b.budget) || 0 },
    sport: {
      semaine: b.seances.length,
      objectif: b.objectif || null,
      aujourdhui: b.seances.filter((s) => jourLocal(new Date(s.date)) === aujourdhui),
    },
    cerveau: { total: Number(b.souvenirs) || 0, neufs: Number(b.souvenirs_neufs) || 0 },
  };
}

let rpcAbsente = false;

// Tout le tableau en une seule requête (fonction tableau_de_bord dans la base),
// sinon, si elle n'est pas encore installée, en plusieurs requêtes envoyées en même temps.
export async function chargerTout(db, maintenant = new Date()) {
  const aujourdhui = jourLocal(maintenant);
  if (!rpcAbsente) {
    const { data, error } = await db.rpc("tableau_de_bord", { p_jour: aujourdhui, p_lundi: debutSemaine(maintenant).toISOString() });
    if (!error) return assembler(data, aujourdhui);
    if (error.code === "PGRST202" || /could not find the function/i.test(error.message)) rpcAbsente = true;
    else throw new Error(error.message);
  }
  return chargerEnPlusieursFois(db, maintenant);
}

async function chargerEnPlusieursFois(db, maintenant) {
  const aujourdhui = jourLocal(maintenant);
  const debutMois = `${aujourdhui.slice(0, 7)}-01`;
  const lundi = debutSemaine(maintenant).toISOString();
  const ilYa7j = new Date(maintenant.getTime() - 7 * 864e5).toISOString();

  const [profil, actions, missions, journal, interventions, depenses, categories, seances, programme, souvenirs, souvenirsNeufs] =
    await Promise.all([
      lire(db.from("profil").select("nom").maybeSingle()),
      lire(db.from("action_a_valider")
        .select("id, type, detail, cout, devise, cree_le, mission_id, mission:mission_id(demande)")
        .eq("statut", "proposee").order("cree_le", { ascending: false }).limit(20)),
      lire(db.from("mission")
        .select("id, demande, statut, resultat, cree_le, terminee_le, etape(id, ordre, action, statut, specialiste)")
        .neq("statut", "annulee").order("cree_le", { ascending: false }).limit(6)),
      lire(db.from("journal").select("id, acteur, quoi, cree_le").order("cree_le", { ascending: false }).limit(8)),
      lire(db.from("intervention")
        .select("id, date, travaux, statut, vehicule:vehicule_id(marque, modele)")
        .or(`statut.eq.en_cours,date.eq.${aujourdhui}`).neq("statut", "annulee")),
      lire(db.from("operation").select("montant").eq("sens", "depense").gte("date", debutMois)),
      lire(db.from("categorie").select("budget_mensuel")),
      lire(db.from("seance").select("id, date, type, duree_min").gte("date", lundi).order("date")),
      lire(db.from("programme").select("jours_par_semaine").eq("actif", true).limit(1).maybeSingle()),
      lire(db.from("memoire").select("id", { count: "exact", head: true })),
      lire(db.from("memoire").select("id", { count: "exact", head: true }).gte("cree_le", ilYa7j)),
    ]);

  return assembler({
    nom: profil?.nom, actions, missions, journal, interventions, seances,
    depense: depenses.reduce((t, o) => t + Math.abs(Number(o.montant) || 0), 0),
    budget: categories.reduce((t, c) => t + (Number(c.budget_mensuel) || 0), 0),
    objectif: programme?.jours_par_semaine, souvenirs, souvenirs_neufs: souvenirsNeufs,
  }, aujourdhui);
}

// Enregistre la décision de Maxime sur une action proposée par l'agent.
export async function decider(db, action, valide) {
  const statut = valide ? "validee" : "refusee";
  const { data, error } = await db.from("action_a_valider")
    .update({ statut, decidee_le: new Date().toISOString() })
    .eq("id", action.id).eq("statut", "proposee").select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Cette action a déjà été traitée.");
  await db.from("journal").insert({
    acteur: "toi",
    quoi: `${valide ? "A validé" : "A refusé"} : ${action.detail}`,
    mission_id: action.mission_id || null,
  });
}

// Envoie une demande à l'agent : elle devient une mission en attente.
export async function envoyerDemande(db, texte) {
  const { data, error } = await db.from("mission").insert({ demande: texte, source: "web" }).select("id").single();
  if (error) throw new Error(error.message);
  await db.from("journal").insert({ acteur: "toi", quoi: `A demandé : ${texte}`, mission_id: data.id });
  return data.id;
}
