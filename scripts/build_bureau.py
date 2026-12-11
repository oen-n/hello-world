"""Construit le kit de classement du bureau Lefort : bureau/Kit_Classement_Lefort.zip
(arborescence, registre Excel des chantiers, règles de classement, fiche chantier modèle).
Relancer : python3 scripts/build_bureau.py"""
import io, os, zipfile, datetime
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule
from openpyxl.worksheet.table import Table, TableStyleInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'bureau')
YEAR = datetime.date.today().year

# Sous-dossiers d'un chantier : identiques à ceux que crée l'appli Relevé (releve/app.js, SOUS_DOSSIERS)
CHANTIER = [
    ('01_Releve_Etat_des_lieux', 'Relevé de l\'appli (rapport, plan DXF, métré, cotes), photos AVANT travaux.'),
    ('02_Plans_Permis_Etudes', 'Plans, permis de construire / déclaration préalable, étude de sol, béton, thermique, DTU utiles.'),
    ('03_Devis', 'Devis numérotés V1, V2… ; le devis signé est renommé « SIGNE ».'),
    ('04_Commandes_Fournisseurs', 'Bons de commande, confirmations, bons de livraison, location (échafaudage, nacelle, benne).'),
    ('05_Sous-traitants', 'Contrats, devis et factures des sous-traitants, leurs attestations (décennale, URSSAF).'),
    ('06_Suivi_Chantier', 'Planning, photos PENDANT les travaux, comptes rendus, avenants, travaux supplémentaires.'),
    ('07_Factures_Paiements', 'Acomptes, situations, facture finale, preuves de paiement, retenue de garantie.'),
    ('08_Reception_Garanties', 'PV de réception, réserves et levée, photos APRÈS, fiches techniques des produits posés (isolant, enduit, tuiles…), DOE.'),
    ('09_Client_Admin_Aides', 'Échanges avec le client, attestation de TVA réduite, dossiers d\'aides (MaPrimeRénov\', CEE, RGE), courriers.'),
]

ENTREPRISE = {
    '01_CHANTIERS': {
        f'{YEAR}': {f'{YEAR}-001_EXEMPLE_Ville': {d: {} for d, _ in CHANTIER}},
        '_MODELE_DOSSIER_CHANTIER': {d: {} for d, _ in CHANTIER},
    },
    '02_ENTREPRISE_ADMIN': {
        '01_Assurances_Decennale_RC': {}, '02_Kbis_Statuts': {}, '03_URSSAF_Attestations_vigilance': {},
        '04_Qualifications_RGE_Qualibat': {}, '05_Banque': {}, '06_Comptable_Impots': {},
    },
    '03_FOURNISSEURS': {'01_Tarifs_Catalogues': {}, '02_Fiches_techniques_produits': {}, '03_Comptes_Contacts': {}},
    '04_PERSONNEL': {'01_Contrats': {}, '02_Habilitations_Formations': {}, '03_Plannings': {}, '04_Securite_EPI': {}},
    '05_MATERIEL_VEHICULES': {'01_Vehicules': {}, '02_Echafaudages_Verifications': {}, '03_Outillage_Entretien': {}},
    '06_MODELES': {'01_Devis_types': {}, '02_Courriers': {}, '03_PV_Reception': {}},
    '07_ARCHIVES': {f'{YEAR - 1}': {}, f'{YEAR}': {}},
    '99_A_CLASSER': {},
}

STATUTS = ['1-Contact', '2-Visite faite', '3-Devis envoyé', '4-Accepté', '5-En cours', '6-Réceptionné', '7-Soldé', 'Perdu / refusé']
TRAVAUX = ['Rénovation', 'Neuf', 'Maçonnerie', 'Couverture', 'Enduit / façade', 'ITE (isolation ext.)', 'Plusieurs']

def registre():
    wb = Workbook()
    ws = wb.active; ws.title = 'Chantiers'
    cols = [('N° chantier', 13), ('Client (NOM)', 20), ('Commune', 16), ('Adresse du chantier', 28), ('Téléphone', 14),
            ('Type de travaux', 18), ('Statut', 16), ('1er contact', 12), ('Visite', 12), ('Devis HT (€)', 13),
            ('Début', 12), ('Fin / réception', 14), ('Reste à encaisser (€)', 15), ('Prochaine action', 30), ('Dossier', 16)]
    hdr = PatternFill('solid', fgColor='15191C'); thin = Side(style='thin', color='C8CED2')
    for i, (t, w) in enumerate(cols, 1):
        c = ws.cell(1, i, t); c.font = Font(bold=True, color='FFFFFF'); c.fill = hdr
        c.alignment = Alignment(vertical='center', wrap_text=True)
        ws.column_dimensions[c.column_letter].width = w
    ws.row_dimensions[1].height = 32
    ex = [f'{YEAR}-001', 'EXEMPLE', 'Ville', '1 rue de l\'Exemple', '', 'ITE (isolation ext.)', '3-Devis envoyé',
          datetime.date(YEAR, 1, 5), datetime.date(YEAR, 1, 9), 18500, None, None, None, 'Relancer le client', None]
    N = 400
    for r in range(2, N + 2):
        for ci in (8, 9, 11, 12): ws.cell(r, ci).number_format = 'DD/MM/YYYY'
        for ci in (10, 13): ws.cell(r, ci).number_format = '#,##0 €'
        # Lien vers le dossier, construit à partir du n°, du client et de la commune (dossier 01_CHANTIERS/année/…)
        ws.cell(r, 15, f'=IF(A{r}="","",HYPERLINK("01_CHANTIERS/"&LEFT(A{r},4)&"/"&A{r}&"_"&B{r}&"_"&C{r},"📁 Ouvrir"))')
        for ci in range(1, 16): ws.cell(r, ci).border = Border(bottom=thin)
    for i, v in enumerate(ex, 1):
        if v is not None: ws.cell(2, i, v)
    for ci in (8, 9, 11, 12): ws.cell(2, ci).number_format = 'DD/MM/YYYY'
    ws.cell(2, 10).number_format = '#,##0 €'
    ws.freeze_panes = 'C2'
    ws.auto_filter.ref = f'A1:O{N + 1}'
    lst = wb.create_sheet('Listes')
    lst['A1'] = 'Statuts'; lst['B1'] = 'Types de travaux'
    for i, s in enumerate(STATUTS, 2): lst.cell(i, 1, s)
    for i, s in enumerate(TRAVAUX, 2): lst.cell(i, 2, s)
    dv1 = DataValidation(type='list', formula1=f'=Listes!$A$2:$A${len(STATUTS) + 1}', allow_blank=True)
    dv2 = DataValidation(type='list', formula1=f'=Listes!$B$2:$B${len(TRAVAUX) + 1}', allow_blank=True)
    ws.add_data_validation(dv1); ws.add_data_validation(dv2)
    dv1.add(f'G2:G{N + 1}'); dv2.add(f'F2:F{N + 1}')
    colors = {'1': 'EEF1F3', '2': 'E3EAFB', '3': 'FFF4CC', '4': 'FFE2CC', '5': 'FFD3B8', '6': 'D8F3E3', '7': 'C3EBD3', 'P': 'F3D6D4'}
    for k, col in colors.items():
        ws.conditional_formatting.add(f'A2:N{N + 1}', FormulaRule(formula=[f'LEFT($G2,1)="{k}"'], fill=PatternFill('solid', fgColor=col)))
    # Tableau de bord
    tb = wb.create_sheet('Tableau de bord', 0)
    tb['A1'] = 'Bureau Lefort – où en sont les chantiers'; tb['A1'].font = Font(bold=True, size=16)
    tb['A3'] = 'Statut'; tb['B3'] = 'Nombre'; tb['C3'] = 'Montant HT'
    for c in ('A3', 'B3', 'C3'): tb[c].font = Font(bold=True, color='FFFFFF'); tb[c].fill = hdr
    for i, s in enumerate(STATUTS, 4):
        tb.cell(i, 1, s); tb.cell(i, 2, f'=COUNTIF(Chantiers!$G:$G,A{i})')
        c = tb.cell(i, 3, f'=SUMIF(Chantiers!$G:$G,A{i},Chantiers!$J:$J)'); c.number_format = '#,##0 €'
    r = 4 + len(STATUTS) + 1
    tb.cell(r, 1, 'Reste à encaisser (total)').font = Font(bold=True)
    c = tb.cell(r, 3, '=SUM(Chantiers!$M:$M)'); c.number_format = '#,##0 €'; c.font = Font(bold=True)
    tb.cell(r + 2, 1, 'Prochain n° de chantier :').font = Font(bold=True)
    tb.cell(r + 2, 3, f'=TEXT(YEAR(TODAY()),"0")&"-"&TEXT(COUNTIF(Chantiers!$A:$A,TEXT(YEAR(TODAY()),"0")&"-*")+1,"000")').font = Font(bold=True, size=14, color='F2651B')
    tb.column_dimensions['A'].width = 30; tb.column_dimensions['B'].width = 10; tb.column_dimensions['C'].width = 18
    # Mode d'emploi
    me = wb.create_sheet('Mode d\'emploi')
    lines = [
        'Une ligne = un chantier, dès le premier appel du client (même si le devis n\'est pas fait).',
        'N° de chantier : année-numéro (ex. ' + f'{YEAR}-014' + '). Le prochain est affiché dans « Tableau de bord ».',
        'Client en MAJUSCULES, sans espace (DUPONT, MARTIN_SCI). Commune sans espace (Mende, Saint-Chely).',
        'Le dossier du chantier porte exactement le nom « N°_CLIENT_Commune » : la colonne Dossier l\'ouvre en un clic.',
        'Ce fichier doit rester à la racine du dossier LEFORT (à côté de 01_CHANTIERS) pour que les liens marchent.',
        'Change le statut dès que ça bouge : les couleurs et le tableau de bord se mettent à jour tout seuls.',
        'Colonne « Prochaine action » : une seule chose à faire, la plus urgente. Filtre-la le matin.',
    ]
    me['A1'] = 'Mode d\'emploi du registre'; me['A1'].font = Font(bold=True, size=14)
    for i, l in enumerate(lines, 3): me.cell(i, 1, f'{i - 2}. {l}')
    me.column_dimensions['A'].width = 120
    b = io.BytesIO(); wb.save(b); return b.getvalue()

CSS = """body{font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#15191c;max-width:860px;margin:0 auto;padding:24px}
h1{font-size:26px;margin:0 0 4px}h2{font-size:19px;margin:26px 0 8px;padding-bottom:4px;border-bottom:3px solid #f2651b}
li{margin:4px 0}code{background:#eef1f3;padding:1px 5px;border-radius:4px}.box{background:#fff4cc;border-radius:10px;padding:10px 14px}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #c8ced2;padding:5px 8px;text-align:left;vertical-align:top}a{color:#1d4fc4}
@media print{body{padding:0}}"""

def regles():
    rows = ''.join(f'<tr><td><code>{d}</code></td><td>{t}</td></tr>' for d, t in CHANTIER)
    return f"""<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Règles de classement – Lefort</title><style>{CSS}</style></head><body>
<h1>Règles de classement du bureau Lefort</h1><p>À imprimer et afficher au bureau. Une seule règle d'or : <b>un chantier = un numéro = un dossier</b>, du premier appel jusqu'à la fin de la garantie décennale.</p>
<h2>1. Un nouveau client appelle</h2><ol>
<li>Ouvrir <code>REGISTRE_CHANTIERS.xlsx</code>, prendre le <b>prochain n°</b> (onglet Tableau de bord) et remplir une ligne.</li>
<li>Copier <code>01_CHANTIERS/_MODELE_DOSSIER_CHANTIER</code> dans <code>01_CHANTIERS/{YEAR}</code> et le renommer <code>N°_CLIENT_Commune</code> (ex. <code>{YEAR}-014_DUPONT_Mende</code>).</li>
<li>Sur la tablette, dans l'appli Relevé, mettre le <b>même n°</b>, le client et la commune : le dossier qu'elle envoie aura le même nom.</li></ol>
<h2>2. Ce qu'on met dans le dossier d'un chantier</h2><table><tr><th>Sous-dossier</th><th>Contenu</th></tr>{rows}</table>
<h2>Devis</h2><p>Avec l'appli Devis (bouton « Faire le devis » dans le Relevé). Le PDF est déjà bien nommé : le ranger dans <code>03_Devis</code>.
Une modification demandée par le client = une nouvelle version (V2, V3…), on ne modifie jamais un devis envoyé. Le devis signé est renommé avec <code>SIGNE</code> à la fin.
Reporter le montant HT et le statut dans le registre.</p>
<h2>3. Nommer les fichiers</h2><p><code>AAAA-MM-JJ_Type_Description</code>, sans accents ni espaces :</p><ul>
<li><code>{YEAR}-03-12_Devis_V2_ITE_facade_nord.pdf</code></li><li><code>{YEAR}-04-02_Commande_Point_P_isolant.pdf</code></li>
<li><code>{YEAR}-05-20_Facture_Acompte_30pc.pdf</code></li><li><code>{YEAR}-06-30_PV_Reception_SIGNE.pdf</code></li></ul>
<p>La date devant : les fichiers se rangent tout seuls dans l'ordre.</p>
<h2>4. En arrivant au bureau (10 minutes)</h2><ol>
<li>Dossiers envoyés par la tablette : « Extraire tout » en choisissant comme destination <code>01_CHANTIERS\\{YEAR}</code> (effacer la fin du chemin proposé par Windows). Le ZIP a déjà le bon nom et les bons sous-dossiers : il complète le dossier du chantier.</li>
<li>Photos du téléphone, papiers scannés, mails : dans le bon chantier, sinon dans <code>99_A_CLASSER</code>. <b>Rien ne reste sur le bureau de l'ordinateur.</b></li>
<li>Registre : mettre à jour statut, dates, montants et « Prochaine action ».</li>
<li>Vider <code>99_A_CLASSER</code> avant de partir.</li></ol>
<h2>5. Chantier terminé</h2><p>Quand il est <b>soldé</b> (tout encaissé, réserves levées) : déplacer le dossier dans <code>07_ARCHIVES/année</code>.
Garder <b>au moins 10 ans</b> (garantie décennale) : PV de réception, factures, fiches techniques, photos avant / après.</p>
<h2>Les dossiers de l'entreprise</h2><ul>
<li><code>01_CHANTIERS</code> tous les chantiers, par année</li><li><code>02_ENTREPRISE_ADMIN</code> assurances, Kbis, URSSAF, RGE / Qualibat, banque, comptable</li>
<li><code>03_FOURNISSEURS</code> tarifs, fiches techniques</li><li><code>04_PERSONNEL</code> contrats, habilitations, plannings, sécurité</li>
<li><code>05_MATERIEL_VEHICULES</code> véhicules, vérifications d'échafaudage, outillage</li><li><code>06_MODELES</code> devis types, courriers, PV de réception</li>
<li><code>07_ARCHIVES</code> chantiers soldés</li><li><code>99_A_CLASSER</code> la boîte d'arrivée, vide chaque soir</li></ul>
</body></html>"""

def fiche_modele():
    links = ''.join(f'<li><a href="{d}/">{d.replace("_", " ")}</a></li>' for d, _ in CHANTIER)
    return f"""<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Fiche chantier</title><style>{CSS}</style></head><body>
<h1>Fiche chantier</h1><p class="box">Les dossiers créés par l'appli Relevé ont une fiche remplie automatiquement (client, adresse, métré, liens).
Pour un dossier créé à la main, tout est dans le registre.</p><h2>Dossiers</h2><ul>{links}</ul></body></html>"""

def lisez_moi(d, t):
    return f'{d}\r\n\r\n{t}\r\n'.encode('utf-8-sig')

def build():
    os.makedirs(OUT, exist_ok=True)
    reg = registre()
    with open(os.path.join(OUT, 'REGISTRE_CHANTIERS.xlsx'), 'wb') as f: f.write(reg)
    with open(os.path.join(OUT, 'regles.html'), 'w', encoding='utf-8') as f: f.write(regles())
    z = zipfile.ZipFile(os.path.join(OUT, 'Kit_Classement_Lefort.zip'), 'w', zipfile.ZIP_DEFLATED)
    def walk(tree, path):
        for name, sub in tree.items():
            p = f'{path}/{name}'
            z.writestr(p + '/', b'')
            desc = dict(CHANTIER).get(name)
            if desc: z.writestr(f'{p}/_A_METTRE_ICI.txt', lisez_moi(name, desc))
            walk(sub, p)
    walk(ENTREPRISE, 'LEFORT')
    for base in (f'LEFORT/01_CHANTIERS/_MODELE_DOSSIER_CHANTIER', f'LEFORT/01_CHANTIERS/{YEAR}/{YEAR}-001_EXEMPLE_Ville'):
        z.writestr(f'{base}/00_FICHE_CHANTIER.html', fiche_modele())
    z.writestr('LEFORT/REGISTRE_CHANTIERS.xlsx', reg)
    z.writestr('LEFORT/00_REGLES_DE_CLASSEMENT.html', regles())
    z.close()

if __name__ == '__main__':
    build()
