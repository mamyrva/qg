const { createClient } = window.supabase; // bibliothèque hébergée sur le site (vendor/)
import { NOYAU_URL, NOYAU_CLE_PUBLIQUE } from "./config.js?v=202612082011";
import { chargerTout, decider, envoyerDemande, jourLocal } from "./donnees.js?v=202612082011";

const db = createClient(NOYAU_URL, NOYAU_CLE_PUBLIQUE, { auth: { persistSession: true, autoRefreshToken: true } });
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ico = (id) => `<svg class="i"><use href="#i-${id}"/></svg>`;
const estMobile = () => matchMedia("(max-width: 760px)").matches;

// ---------- formats ----------
const heure = (d) => { const x = new Date(d); return `${x.getHours()} h ${String(x.getMinutes()).padStart(2, "0")}`; };
const euros = (n, devise = "EUR") => new Intl.NumberFormat("fr-FR", { style: "currency", currency: devise, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
const jourCourt = (d) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(d));
const quand = (d) => (jourLocal(new Date(d)) === jourLocal() ? heure(d) : jourCourt(d));
function listeFr(items) { return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} et ${items.at(-1)}`; }
const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

// ---------- petit message ----------
let minuteur;
function message(texte, erreur = false) {
  const t = $("#toast");
  t.textContent = texte;
  t.classList.toggle("erreur-t", erreur);
  t.classList.add("visible");
  clearTimeout(minuteur);
  minuteur = setTimeout(() => t.classList.remove("visible"), 3200);
}

// ---------- rendu ----------
function rendreEnTete(d) {
  const now = new Date();
  const jour = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(now);
  $("#date").innerHTML = `<b>${esc(jour.charAt(0).toUpperCase() + jour.slice(1))}</b> · ${heure(now)}`;
  const salut = now.getHours() >= 18 || now.getHours() < 5 ? "Bonsoir" : "Bonjour";
  const nom = d.nom || "Maxime";
  $("#bonjour").textContent = `${salut} ${nom}.`;
  document.querySelectorAll("[data-sortir].moi").forEach((b) => (b.textContent = nom.charAt(0).toUpperCase()));
}

function rendreBrief(d) {
  const morceaux = [];
  if (d.actions.length) morceaux.push(`<a href="#valider">${pluriel(d.actions.length, "action à valider", "actions à valider")}</a>`);
  const enCours = d.missions.filter((m) => ["en_attente", "en_cours", "a_valider"].includes(m.statut)).length;
  if (enCours) morceaux.push(`ton agent travaille sur <a href="#missions">${pluriel(enCours, "mission", "missions")}</a>`);
  if (d.atelier.aujourdhui.length) morceaux.push(`<a href="#jour">${pluriel(d.atelier.aujourdhui.length, "intervention", "interventions")} à l'atelier</a>`);
  if (d.sport.aujourdhui.length) morceaux.push(`<a href="#jour">une séance de sport</a>`);
  $("#brief-texte").innerHTML = morceaux.length
    ? `Aujourd'hui : ${listeFr(morceaux)}.`
    : "Rien ne t'attend pour l'instant. Demande quelque chose à ton agent quand tu veux, il s'en occupe.";
  $("#brief-source").textContent = `Mis à jour à ${heure(new Date())}, d'après ta base QG.`;
}

const TYPES = { achat: "Achat", reservation: "Réservation", message: "Message", paiement: "Paiement", autre: "Action" };

function rendreActions(d) {
  const nb = $("#nb-valider");
  nb.hidden = !d.actions.length;
  nb.textContent = d.actions.length;
  const zone = $("#actions");
  if (!d.actions.length) {
    zone.style.display = "block";
    zone.innerHTML = `<div class="vide"><b>Rien à valider.</b>Quand ton agent voudra acheter, réserver ou envoyer un message pour toi, il te le proposera ici d'abord.</div>`;
    return;
  }
  zone.style.display = "";
  zone.innerHTML = d.actions.map((a) => `
    <article class="action" data-id="${esc(a.id)}">
      <div class="haut">
        <div>
          <div class="quoi">${esc(a.detail)}</div>
          <div class="details">${esc(TYPES[a.type] || "Action")} · proposée ${jourLocal(new Date(a.cree_le)) === jourLocal() ? "à " + heure(a.cree_le) : "le " + jourCourt(a.cree_le)}</div>
        </div>
        ${a.cout != null ? `<div class="montant num">${esc(euros(Number(a.cout), a.devise))}</div>` : ""}
      </div>
      ${a.mission?.demande ? `<div class="pourquoi">${ico("pourquoi")}<span><b>Pour ta demande :</b> « ${esc(a.mission.demande)} »</span></div>` : ""}
      <div class="boutons">
        <button class="btn valider" data-act="ok">${ico("ok")}Valider</button>
        <button class="btn refuser" data-act="non">${ico("non")}Refuser</button>
      </div>
      <div class="resultat" role="status"></div>
    </article>`).join("");
  zone.querySelectorAll(".action .btn").forEach((b) => b.addEventListener("click", async () => {
    const carte = b.closest(".action");
    const action = d.actions.find((a) => a.id === carte.dataset.id);
    const ok = b.dataset.act === "ok";
    carte.querySelectorAll(".btn").forEach((x) => (x.disabled = true));
    try {
      await decider(db, action, ok);
      carte.classList.add("faite");
      if (!ok) carte.classList.add("refusee");
      carte.querySelector(".resultat").innerHTML = ok ? `${ico("ok")}Validé, ton agent s'en occupe.` : `${ico("non")}Refusé, ton agent ne fera rien.`;
      d.actions = d.actions.filter((a) => a.id !== action.id);
      nb.textContent = d.actions.length;
      nb.hidden = !d.actions.length;
      setTimeout(rafraichir, 2500);
    } catch (e) {
      carte.querySelectorAll(".btn").forEach((x) => (x.disabled = false));
      message(`Pas enregistré : ${e.message}`, true);
    }
  }));
}

function rendreJournee(d) {
  const timed = d.sport.aujourdhui.map((s) => ({ t: new Date(s.date), titre: `Séance ${s.type === "muscu" ? "de muscu" : s.type}`, sous: s.duree_min ? `${s.duree_min} min` : "" }));
  const sansHeure = d.atelier.aujourdhui.map((i) => ({ titre: i.travaux, sous: [i.vehicule?.marque, i.vehicule?.modele].filter(Boolean).join(" ") || "Atelier" }));
  const zone = $("#journee");
  if (!timed.length && !sansHeure.length) {
    zone.innerHTML = `<div class="vide nu"><b>Rien de prévu aujourd'hui dans QG.</b>Ton agenda Apple apparaîtra ici quand ton agent y aura accès.</div>`;
    return;
  }
  const now = new Date();
  const debut = Math.min(8, ...timed.map((x) => x.t.getHours()), now.getHours());
  const fin = Math.max(20, ...timed.map((x) => x.t.getHours() + 1), now.getHours() + 1);
  const pos = (date) => ((date.getHours() + date.getMinutes() / 60 - debut) / (fin - debut)) * 100;
  const heures = [];
  for (let h = debut; h <= fin; h += 2) heures.push(`<span data-left="${((h - debut) / (fin - debut)) * 100}">${h} h</span>`);
  const frise = timed.length ? `
    <div class="frise">
      ${timed.map((x) => `<i class="tic" data-left="${pos(x.t)}"></i>`).join("")}
      ${timed.map((x) => { const p = pos(x.t); const finDroite = p > 75; return `<div class="rdv${x.t < now ? " passe" : ""}${finDroite ? " fin" : ""}" ${finDroite ? 'data-right="0"' : `data-left="${p}"`} data-width="22"><b>${esc(x.titre)}</b><span>${heure(x.t)}${x.sous ? " · " + esc(x.sous) : ""}</span></div>`; }).join("")}
      <div class="maintenant" data-left="${pos(now)}" data-heure="${heure(now)}"></div>
      <div class="ligne"></div>
      <div class="heures num">${heures.join("")}</div>
    </div>
    <ul class="liste-jour">${timed.map((x) => `<li class="${x.t < now ? "passe" : ""}"><time class="num">${heure(x.t)}</time><div><b>${esc(x.titre)}</b><span>${esc(x.sous)}</span></div></li>`).join("")}</ul>` : "";
  const liste = sansHeure.length ? `<ul class="jour-sans-heure">${sansHeure.map((x) => `<li><span>Atelier</span><div><b>${esc(x.titre)}</b> · <span>${esc(x.sous)}</span></div></li>`).join("")}</ul>` : "";
  zone.innerHTML = frise + liste + `<p class="note">Ton agenda Apple s'ajoutera ici quand ton agent y aura accès.</p>`;
  // positions posées par le script (la page interdit les styles écrits dans le HTML)
  zone.querySelectorAll("[data-left]").forEach((el) => (el.style.left = `${el.dataset.left}%`));
  zone.querySelectorAll("[data-right]").forEach((el) => (el.style.right = `${el.dataset.right}%`));
  zone.querySelectorAll("[data-width]").forEach((el) => (el.style.width = `${el.dataset.width}%`));
}

const STATUTS = {
  en_attente: ["cours", "En attente"], en_cours: ["cours", "En cours"], a_valider: ["toi", "Attend ta réponse"],
  faite: ["fini", "Terminée"], echouee: ["toi", "Échouée"],
};

function rendreMissions(d) {
  const zone = $("#liste-missions");
  if (!d.missions.length) {
    zone.innerHTML = `<div class="vide"><b>Aucune mission pour l'instant.</b>Écris ou dis à ton agent ce que tu veux dans la barre du haut : ta demande arrive ici et il s'en occupe.</div>`;
    return;
  }
  zone.innerHTML = `<div class="missions">${d.missions.map((m) => {
    const [classe, libelle] = STATUTS[m.statut] || ["fini", m.statut];
    const etapes = [...(m.etape || [])].sort((a, b) => a.ordre - b.ordre);
    const faites = etapes.filter((e) => e.statut === "faite").length;
    const courante = etapes.find((e) => e.statut !== "faite");
    let ligne;
    if (etapes.length && courante) ligne = `<em>Étape ${faites + 1} sur ${etapes.length}</em> · ${esc(courante.action)}`;
    else if (m.resultat) ligne = esc(m.resultat);
    else ligne = `Demandée ${jourLocal(new Date(m.cree_le)) === jourLocal() ? "à " + heure(m.cree_le) : "le " + jourCourt(m.cree_le)}`;
    const barres = etapes.map((e) => `<i class="${e.statut === "faite" ? "ok" : e === courante ? "ici" : ""}"></i>`).join("");
    return `<div class="mission"><b>${esc(m.demande)}</b><span class="statut ${classe}">${esc(libelle)}</span><span class="etapes">${ligne}</span>${barres ? `<div class="pas">${barres}</div>` : ""}</div>`;
  }).join("")}</div>`;
}

function rendreEspaces(d) {
  const f = d.finances;
  const lignes = [
    ["atelier", "Atelier", "interventions en cours", d.atelier.enCours, d.atelier.aujourdhui.length ? `dont ${d.atelier.aujourdhui.length} aujourd'hui` : "aucune aujourd'hui"],
    ["finances", "Finances", "dépensé ce mois-ci", euros(f.depense), f.budget ? `${Math.round((f.depense / f.budget) * 100)} % du budget` : "pas de budget"],
    ["sport", "Sport", "séances cette semaine", d.sport.objectif ? `${d.sport.semaine} / ${d.sport.objectif}` : d.sport.semaine, d.sport.aujourdhui.length ? "une aujourd'hui" : "aucune aujourd'hui"],
    ["cerveau", "Cerveau", "choses retenues sur toi", d.cerveau.total, d.cerveau.neufs ? `${d.cerveau.neufs} cette semaine` : "rien de neuf"],
  ];
  $("#liste-espaces").innerHTML = lignes.map(([id, nom, sous, chiffre, petit]) => `
    <a class="espace ${id}" href="#espaces"><span class="ico">${ico(id)}</span><span><span class="nom">${nom}</span><br><span class="sous">${sous}</span></span><span class="chiffre num">${esc(chiffre)}<small>${esc(petit)}</small></span></a>`).join("");
}

function acteurLisible(a) {
  if (a === "toi") return "Toi";
  if (a === "chef") return "Ton agent";
  if (a?.startsWith("specialiste:")) return `Agent ${a.slice(12)}`;
  return a || "Ton agent";
}

function rendreJournal(d) {
  $("#journal").innerHTML = d.journal.length
    ? d.journal.map((j) => `<li><time class="num">${esc(quand(j.cree_le))}</time><span><b>${esc(acteurLisible(j.acteur))}</b> ${esc(j.quoi)}</span></li>`).join("")
    : `<li class="seul">Le journal se remplira dès que ton agent fera quelque chose.</li>`;
}

// ---------- chargement ----------
let enCours = false;
async function rafraichir() {
  if (enCours) return;
  enCours = true;
  try {
    const d = await chargerTout(db);
    rendreEnTete(d); rendreBrief(d); rendreActions(d); rendreJournee(d); rendreMissions(d); rendreEspaces(d); rendreJournal(d);
  } catch (e) {
    message(`Impossible de charger tes données : ${e.message}`, true);
  } finally {
    enCours = false;
  }
}

// ---------- écrans ----------
function montrer(connecte) {
  $("#ecran-connexion").hidden = connecte;
  $("#ecran-app").hidden = !connecte;
  $("#onglets").hidden = !connecte;
  if (connecte) rafraichir();
}

$("#form-connexion").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const btn = f.querySelector("button");
  $("#erreur-connexion").textContent = "";
  btn.disabled = true;
  btn.textContent = "Connexion…";
  const { error } = await db.auth.signInWithPassword({ email: f.email.value.trim(), password: f.mdp.value });
  btn.disabled = false;
  btn.textContent = "Se connecter";
  if (error) {
    $("#erreur-connexion").textContent = /invalid/i.test(error.message) ? "E-mail ou mot de passe incorrect." : `Connexion impossible : ${error.message}`;
    return;
  }
  f.mdp.value = "";
});

document.querySelectorAll("[data-sortir]").forEach((b) => b.addEventListener("click", async (e) => {
  e.preventDefault();
  if (!confirm("Te déconnecter de QG sur cet appareil ?")) return;
  await db.auth.signOut();
}));

db.auth.onAuthStateChange((evenement, session) => {
  if (evenement === "INITIAL_SESSION" || evenement === "SIGNED_IN" || evenement === "SIGNED_OUT") montrer(!!session);
});

// ---------- parler à l'agent ----------
const formParler = $("#form-parler");
if (estMobile()) formParler.demande.placeholder = "Demande à ton agent…";
formParler.addEventListener("submit", async (e) => {
  e.preventDefault();
  const texte = formParler.demande.value.trim();
  if (!texte) { formParler.demande.focus(); return; }
  formParler.querySelectorAll("button, input").forEach((x) => (x.disabled = true));
  try {
    await envoyerDemande(db, texte);
    formParler.demande.value = "";
    message("C'est noté, ton agent s'en occupe.");
    rafraichir();
  } catch (err) {
    message(`Pas envoyé : ${err.message}`, true);
  } finally {
    formParler.querySelectorAll("button, input").forEach((x) => (x.disabled = false));
  }
});

const Reconnaissance = window.SpeechRecognition || window.webkitSpeechRecognition;
$("#micro").addEventListener("click", () => {
  if (!Reconnaissance) {
    formParler.demande.focus();
    message("Utilise le micro du clavier pour dicter.");
    return;
  }
  const r = new Reconnaissance();
  r.lang = "fr-FR";
  r.interimResults = false;
  const btn = $("#micro");
  btn.classList.add("ecoute");
  r.onresult = (ev) => { formParler.demande.value = ev.results[0][0].transcript; formParler.demande.focus(); };
  r.onerror = () => message("Je n'ai pas entendu, réessaie.", true);
  r.onend = () => btn.classList.remove("ecoute");
  r.start();
});

// ---------- thème ----------
document.querySelector(".theme").addEventListener("click", () => {
  const t = document.documentElement.dataset.theme === "clair" ? "sombre" : "clair";
  document.documentElement.dataset.theme = t;
  localStorage.setItem("qg-theme", t);
});

// ---------- se tenir à jour ----------
document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("#ecran-app").hidden) rafraichir(); });
setInterval(() => { if (!document.hidden && !$("#ecran-app").hidden) rafraichir(); }, 60_000);

// ---------- démarrage instantané (cache des fichiers du site, jamais des données) ----------
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
