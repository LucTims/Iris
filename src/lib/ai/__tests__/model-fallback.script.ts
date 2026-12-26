import { providerOf, fallbackChain } from '../model-fallback';

// Runner léger pour exécution directe en Node (même convention que les autres tests).
if (typeof (globalThis as any).describe === 'undefined') {
  (globalThis as any).describe = (name: string, fn: () => void) => {
    console.log(`\n--- ${name} ---`);
    fn();
  };
  (globalThis as any).test = (name: string, fn: () => void) => {
    try {
      fn();
      console.log(`  [✅ PASS] ${name}`);
    } catch (err: any) {
      console.error(`  [❌ FAIL] ${name}:`, err.message || err);
      process.exitCode = 1;
    }
  };
  (globalThis as any).expect = (actual: any) => ({
    toBe: (expected: any) => {
      if (actual !== expected) throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    },
    toEqual: (expected: any) => {
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
      }
    },
  });
}

describe('Repli automatique entre fournisseurs IA', () => {
  describe('providerOf', () => {
    test('reconnaît Gemini, OpenAI, Anthropic, Mistral, Groq et OpenRouter', () => {
      expect(providerOf('gemini-3.6-flash')).toBe('google');
      expect(providerOf('gpt-4o-mini')).toBe('openai');
      expect(providerOf('claude-3-5-sonnet-20241022')).toBe('anthropic');
      expect(providerOf('mistral-small-latest')).toBe('mistral');
      expect(providerOf('groq/llama-3.3-70b-versatile')).toBe('groq');
      expect(providerOf('openrouter/free')).toBe('openrouter');
      expect(providerOf('meta-llama/llama-3.3-70b-instruct:free')).toBe('openrouter');
    });

    test('retombe sur Google pour un identifiant inconnu', () => {
      expect(providerOf('modele-inconnu')).toBe('google');
    });
  });

  describe('fallbackChain', () => {
    const savedEnv = {
      MISTRAL_API_KEY: process.env.MISTRAL_API_KEY,
      GROQ_API_KEY: process.env.GROQ_API_KEY,
      OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
      AI_PREFER_FREE_PROVIDERS: process.env.AI_PREFER_FREE_PROVIDERS,
    };

    const resetEnv = () => {
      for (const [k, v] of Object.entries(savedEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    };

    test('garde le modèle demandé en premier (sans clés gratuites)', () => {
      delete process.env.MISTRAL_API_KEY;
      delete process.env.GROQ_API_KEY;
      delete process.env.OPENROUTER_API_KEY;
      delete process.env.AI_PREFER_FREE_PROVIDERS;
      try {
        expect(fallbackChain('gpt-4o-mini')[0]).toBe('gpt-4o-mini');
        expect(fallbackChain('gemini-3.6-flash')[0]).toBe('gemini-3.6-flash');
      } finally {
        resetEnv();
      }
    });

    test('couvre les TROIS fournisseurs de base (une clé morte n\'en touche qu\'un)', () => {
      delete process.env.MISTRAL_API_KEY;
      delete process.env.GROQ_API_KEY;
      delete process.env.OPENROUTER_API_KEY;
      delete process.env.AI_PREFER_FREE_PROVIDERS;
      try {
        for (const model of ['gemini-3.6-flash', 'gpt-4o-mini', 'claude-3-5-sonnet-20241022']) {
          const providers = fallbackChain(model).map(providerOf);
          expect(providers.length).toBe(3);
          expect([...new Set(providers)].sort().join(',')).toBe('anthropic,google,openai');
        }
      } finally {
        resetEnv();
      }
    });

    test('ajoute Mistral, Groq et OpenRouter quand leurs clés sont configurées', () => {
      process.env.MISTRAL_API_KEY = 'test-mistral';
      process.env.GROQ_API_KEY = 'test-groq';
      process.env.OPENROUTER_API_KEY = 'test-or';
      delete process.env.AI_PREFER_FREE_PROVIDERS;
      try {
        const chain = fallbackChain('gemini-3.6-flash');
        expect(chain[0]).toBe('gemini-3.6-flash');
        expect(chain.includes('mistral-small-latest')).toBe(true);
        expect(chain.includes('groq/llama-3.3-70b-versatile')).toBe(true);
        expect(chain.includes('openrouter/free')).toBe(true);
        expect(chain.length).toBe(6);
      } finally {
        resetEnv();
      }
    });

    test('place les fournisseurs gratuits EN TÊTE quand AI_PREFER_FREE_PROVIDERS=true', () => {
      process.env.MISTRAL_API_KEY = 'test-mistral';
      process.env.GROQ_API_KEY = 'test-groq';
      delete process.env.OPENROUTER_API_KEY;
      process.env.AI_PREFER_FREE_PROVIDERS = 'true';
      try {
        const chain = fallbackChain('gemini-3.6-flash');
        expect(chain[0]).toBe('mistral-small-latest');
        expect(chain[1]).toBe('groq/llama-3.3-70b-versatile');
        expect(chain[2]).toBe('gemini-3.6-flash');
      } finally {
        resetEnv();
      }
    });

    test('ne répète jamais deux fois le même modèle', () => {
      const chain = fallbackChain('gemini-3.6-flash');
      expect(chain.length).toBe(new Set(chain).size);
    });
  });
});
