# Lista de prompts (opcional)

O ícone atual do PhysicsTEX (`dados/icone.svg`) foi desenhado por código: o gato de Schrödinger **vivo, de corpo
inteiro, fora da caixa**: só o gato, um malhado laranja sentado de perfil, olhando para cima e esticando uma pata da
frente (pose tirada do molde que o James mandou, só como referência). Ele já funciona em todos os tamanhos. Se quiser um ícone mais
caprichado, gere com o prompt abaixo e salve a imagem em `arte/` (com qualquer nome). Eu recorto, tiro o fundo,
gero os tamanhos e instalo.

**Como fazer:** cole o prompt no ChatGPT (gera a base). Se quiser variações (outra cor, outra expressão), abra
uma conversa nova no Gemini, anexe a imagem gerada e peça só a mudança.

---

## 1. Ícone do app (ChatGPT)

```
App icon for a minimalist LaTeX editor called "PhysicsTEX", in a modern flat-vector style with subtle soft shading
and a thin dark brown outline. Schrödinger's cat — clearly ALIVE and playful — and NOTHING ELSE: no letters, no symbols, no box, no stars, no
background objects. FULL BODY, seen in side profile facing right: an orange tabby cat SITTING, head tilted UP looking
at the top-right corner, one front paw RAISED and stretched forward, the other front leg straight on the ground,
tail lying on the ground behind it and curling up at the tip. Visible cat details: green eye, small pink nose,
whiskers, pink inner ears, cream chest and muzzle, soft tabby stripes. Clean composition, readable at small sizes,
no text. The cat alone, centered, on a flat solid magenta background (#FF00FF), square image.
```

---

## 2. Gato do tutorial (opcional; hoje ele é desenhado por código)

O tutorial usa o gato em duas poses: de frente (falando) e de costas (apontando com uma pata que gira até o botão).
Para trocar pela arte gerada: a base no ChatGPT, as outras duas no Gemini editando a base (conversa nova, anexar
sempre a base). Salve em `arte/` com qualquer nome; eu recorto o braço, acerto o ombro e troco no código.

**2a. Base, de frente (ChatGPT):**
```
Cute cartoon orange tabby cat sitting upright and facing the viewer, full body, centered, in a modern flat-vector
style with soft banded shading and a thin dark brown outline: cream chest and muzzle, big green eyes, small pink
nose, white whiskers, pink inner ears, soft tabby stripes, tail curling to the right side. Friendly expression with
the mouth slightly open as if talking. Nothing else in the image. Flat solid magenta background (#FF00FF), square.
```

**2b. De costas, sem braço (Gemini, editando a base):**
```
Edit this image: show the same cat from BEHIND (we see its back, the back of the head and the backs of the ears,
no face), same size, same position, same colors, same style and same magenta background. Both front legs down and
hidden by the body. Keep everything else identical.
```

**2c. Só o braço (Gemini, editando a 2b):**
```
Edit this image: remove the cat and draw only its right front leg stretched horizontally to the right, as if
pointing, with the paw (cream, small toe lines) at the right end and the shoulder end on the left, same fur, same
outline and same style. Same magenta background.
```
