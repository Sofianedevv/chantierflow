import { renderTelioEmail } from './mail-template.js';

describe('renderTelioEmail', () => {
  const { html, text } = renderTelioEmail({
    badge: 'Espace Artisan',
    title: 'Devis « <b>Cuisine</b> »',
    greeting: 'Bonjour Tom & "Fils",',
    paragraphs: ['Montant : 1 200,00 €'],
    steps: ['Compléter le profil'],
    cta: { label: 'Confirmer', url: 'https://telio.test/verify?token=a&b=1' },
    notes: ['Ce lien est valable 24 heures.'],
  });

  it("porte l'identité Telio, le lien d'action et échappe les variables", () => {
    expect(html).toContain('Telio');
    expect(html).toContain('#2563EB');
    expect(html).toContain('href="https://telio.test/verify?token=a&#38;b=1"');
    expect(html).toContain('&#60;b&#62;Cuisine&#60;/b&#62;');
    expect(html).toContain('Tom &#38; &#34;Fils&#34;');
    expect(html).not.toContain('<b>Cuisine');
  });

  it('produit une version texte brut lisible, sans HTML', () => {
    expect(text).toBe(
      [
        'Bonjour Tom & "Fils",',
        '',
        'Montant : 1 200,00 €',
        '',
        '1. Compléter le profil',
        '',
        'Confirmer : https://telio.test/verify?token=a&b=1',
        '',
        'Ce lien est valable 24 heures.',
        '',
        "L'équipe Telio",
      ].join('\n'),
    );
  });
});
