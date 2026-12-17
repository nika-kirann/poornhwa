// "Scarlet", the site's hostess: an adult woman drawn as an SVG so every part can be animated
// (eyes follow the cursor, blink, wink, kiss, blush, heart eyes). Styling and motion live in
// public/css/style.css; presentation attributes only, because the CSP forbids inline styles.

const SKIN = '#f7d9cc';
const SKIN_SHADE = '#e9b7a6';

function mascotSvg({ id = 'm' } = {}) {
  // `id` keeps gradient ids unique if the drawing appears twice on a page.
  const u = (name) => `${id}-${name}`;
  return `<svg class="mascot-svg" viewBox="0 0 300 360" role="img" aria-label="Scarlet, your hostess">
  <defs>
    <linearGradient id="${u('hair')}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#5a1430"/><stop offset=".55" stop-color="#3b0b1f"/><stop offset="1" stop-color="#1f0612"/>
    </linearGradient>
    <linearGradient id="${u('hairhi')}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b03a63" stop-opacity=".9"/><stop offset="1" stop-color="#b03a63" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="${u('dress')}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2a0f1c"/><stop offset=".5" stop-color="#12070d"/><stop offset="1" stop-color="#3a1426"/>
    </linearGradient>
    <linearGradient id="${u('lips')}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#c2124f"/><stop offset="1" stop-color="#8e0b3a"/>
    </linearGradient>
    <radialGradient id="${u('iris')}" cx=".5" cy=".4" r=".6">
      <stop offset="0" stop-color="#ffb08a"/><stop offset=".55" stop-color="#d9475f"/><stop offset="1" stop-color="#6d0f2c"/>
    </radialGradient>
    <radialGradient id="${u('skin')}" cx=".5" cy=".35" r=".7">
      <stop offset="0" stop-color="#fde6dc"/><stop offset="1" stop-color="${SKIN}"/>
    </radialGradient>
    <clipPath id="${u('eyeL')}"><path d="M107 141 C114 131 131 131 139 145 C131 152 115 152 107 141Z"/></clipPath>
    <clipPath id="${u('eyeR')}"><path d="M193 141 C186 131 169 131 161 145 C169 152 185 152 193 141Z"/></clipPath>
  </defs>

  <g class="m-breathe">
    <!-- hair, back layer -->
    <path class="m-hair-back" fill="url(#${u('hair')})" d="M150 34 C110 34 82 58 78 104 C74 142 80 172 70 206 C62 236 50 252 56 284 C60 304 52 318 58 334 L242 334 C248 318 240 304 244 284 C250 252 238 236 230 206 C220 172 226 142 222 104 C218 58 190 34 150 34Z"/>

    <!-- shoulders and neck -->
    <path fill="${SKIN}" d="M128 190 L126 236 C110 250 76 262 52 280 C36 292 30 318 28 360 L272 360 C270 318 264 292 248 280 C224 262 190 250 174 236 L172 190Z"/>
    <path fill="${SKIN_SHADE}" opacity=".55" d="M128 214 C140 226 160 226 172 214 L173 236 C160 246 140 246 127 236Z"/>
    <path fill="none" stroke="${SKIN_SHADE}" stroke-width="2" stroke-linecap="round" opacity=".8" d="M102 268 C116 262 130 262 140 266 M198 268 C184 262 170 262 160 266"/>

    <!-- off-shoulder evening dress -->
    <path fill="url(#${u('dress')})" d="M26 360 C28 330 34 308 44 300 C70 296 96 304 118 318 C130 326 140 330 150 322 C160 330 170 326 182 318 C204 304 230 296 256 300 C266 308 272 330 274 360Z"/>
    <path fill="none" stroke="#ff5c8a" stroke-opacity=".45" stroke-width="1.6" d="M44 300 C70 296 96 304 118 318 C130 326 140 330 150 322 C160 330 170 326 182 318 C204 304 230 296 256 300"/>

    <!-- choker with a ruby heart -->
    <path fill="none" stroke="#14060c" stroke-width="6" d="M127 222 C140 230 160 230 173 222"/>
    <path class="m-gem" fill="#e0154f" stroke="#ff9ab6" stroke-width=".8" d="M150 230 C147 226 142 228 143 232 C144 236 150 240 150 240 C150 240 156 236 157 232 C158 228 153 226 150 230Z"/>

    <!-- head -->
    <g class="m-head">
      <!-- face -->
      <path fill="url(#${u('skin')})" d="M100 112 C98 140 102 166 116 186 C128 202 140 212 150 214 C160 212 172 202 184 186 C198 166 202 140 200 112 C198 80 178 64 150 64 C122 64 102 80 100 112Z"/>
      <path fill="${SKIN_SHADE}" opacity=".35" d="M104 160 C110 182 128 204 150 212 C136 200 120 182 112 160Z"/>

      <!-- blush -->
      <g class="m-blush">
        <ellipse cx="120" cy="167" rx="13" ry="6" fill="#ff5f8f"/>
        <ellipse cx="180" cy="167" rx="13" ry="6" fill="#ff5f8f"/>
      </g>

      <!-- eyebrows -->
      <g class="m-brows" fill="none" stroke="#3b0b1f" stroke-width="2.4" stroke-linecap="round">
        <path d="M105 124 C113 116 126 115 137 121"/>
        <path d="M195 124 C187 116 174 115 163 121"/>
      </g>

      <!-- left eye -->
      <g class="m-eye m-eye-l">
        <g class="m-eye-open">
          <path class="m-shadow" fill="#b0305f" opacity=".28" d="M102 138 C110 124 132 122 142 142 C132 132 114 130 102 138Z"/>
          <path fill="#fff6f4" d="M107 141 C114 131 131 131 139 145 C131 152 115 152 107 141Z"/>
          <g clip-path="url(#${u('eyeL')})">
            <g class="m-look">
              <circle cx="123" cy="143" r="8" fill="url(#${u('iris')})"/>
              <circle cx="123" cy="143" r="3.6" fill="#2a0410"/>
              <circle cx="120.5" cy="140" r="2.1" fill="#fff"/>
              <circle cx="126" cy="146" r="1" fill="#fff" opacity=".8"/>
              <path class="m-heart-eye" fill="#ff2e63" d="M123 141 C121 137 115 138 116 143 C117 147 123 150 123 150 C123 150 129 147 130 143 C131 138 125 137 123 141Z"/>
            </g>
            <path fill="#e9b7a6" opacity=".5" d="M105 134 C116 128 132 130 141 142 L141 136 C132 126 114 126 105 134Z"/>
          </g>
          <path fill="none" stroke="#1c0610" stroke-width="2.8" stroke-linecap="round" d="M104 138 C113 130 131 129 140 145"/>
          <path fill="#1c0610" d="M104 138 L96 132 L101 140Z"/>
          <path fill="none" stroke="#1c0610" stroke-width="1.3" stroke-linecap="round" d="M108 134 L103 129 M113 131.5 L110 126 M119 130.5 L118 125"/>
          <path fill="none" stroke="#b77a6e" stroke-width="1" opacity=".7" d="M110 146 C118 151 130 151 137 147"/>
        </g>
        <path class="m-eye-shut" fill="none" stroke="#1c0610" stroke-width="2.6" stroke-linecap="round" d="M105 142 C114 150 130 150 140 144 M105 142 L97 137"/>
      </g>

      <!-- right eye -->
      <g class="m-eye m-eye-r">
        <g class="m-eye-open">
          <path class="m-shadow" fill="#b0305f" opacity=".28" d="M198 138 C190 124 168 122 158 142 C168 132 186 130 198 138Z"/>
          <path fill="#fff6f4" d="M193 141 C186 131 169 131 161 145 C169 152 185 152 193 141Z"/>
          <g clip-path="url(#${u('eyeR')})">
            <g class="m-look">
              <circle cx="177" cy="143" r="8" fill="url(#${u('iris')})"/>
              <circle cx="177" cy="143" r="3.6" fill="#2a0410"/>
              <circle cx="174.5" cy="140" r="2.1" fill="#fff"/>
              <circle cx="180" cy="146" r="1" fill="#fff" opacity=".8"/>
              <path class="m-heart-eye" fill="#ff2e63" d="M177 141 C175 137 169 138 170 143 C171 147 177 150 177 150 C177 150 183 147 184 143 C185 138 179 137 177 141Z"/>
            </g>
            <path fill="#e9b7a6" opacity=".5" d="M195 134 C184 128 168 130 159 142 L159 136 C168 126 186 126 195 134Z"/>
          </g>
          <path fill="none" stroke="#1c0610" stroke-width="2.8" stroke-linecap="round" d="M196 138 C187 130 169 129 160 145"/>
          <path fill="#1c0610" d="M196 138 L204 132 L199 140Z"/>
          <path fill="none" stroke="#1c0610" stroke-width="1.3" stroke-linecap="round" d="M192 134 L197 129 M187 131.5 L190 126 M181 130.5 L182 125"/>
          <path fill="none" stroke="#b77a6e" stroke-width="1" opacity=".7" d="M190 146 C182 151 170 151 163 147"/>
        </g>
        <path class="m-eye-shut" fill="none" stroke="#1c0610" stroke-width="2.6" stroke-linecap="round" d="M195 142 C186 150 170 150 160 144 M195 142 L203 137"/>
      </g>

      <!-- nose -->
      <path fill="none" stroke="#c98d7e" stroke-width="1.6" stroke-linecap="round" d="M151 156 C150 163 148 168 146 171 C148 173 151 173 153 172"/>

      <!-- beauty mark -->
      <circle cx="166" cy="192" r="1.5" fill="#4a1a24"/>

      <!-- mouth: smirk (default), kiss, open -->
      <g class="m-mouth m-mouth-smile">
        <path fill="url(#${u('lips')})" d="M136 186 C141 182 146 181 150 183 C154 181 160 182 166 184 C161 194 154 198 150 198 C144 198 139 193 136 186Z"/>
        <path fill="none" stroke="#6d0a2c" stroke-width="1.4" stroke-linecap="round" d="M136 186 C143 189 157 189 166 184"/>
        <path fill="#fff" opacity=".45" d="M146 192 C149 193 153 193 156 191 C153 195 149 195 146 192Z"/>
      </g>
      <g class="m-mouth m-mouth-kiss">
        <path fill="url(#${u('lips')})" d="M144 188 C146 183 154 183 156 188 C158 193 154 198 150 198 C146 198 142 193 144 188Z"/>
        <path fill="none" stroke="#6d0a2c" stroke-width="1.2" d="M145 190 C148 191 152 191 155 190"/>
      </g>
      <g class="m-mouth m-mouth-open">
        <path fill="url(#${u('lips')})" d="M137 185 C142 181 147 181 150 183 C153 181 158 181 163 185 C160 197 155 201 150 201 C145 201 140 197 137 185Z"/>
        <path fill="#5a0822" d="M141 187 C146 190 154 190 159 187 C157 194 153 197 150 197 C147 197 143 194 141 187Z"/>
        <path fill="#fff" d="M143 187.5 C147 189.5 153 189.5 157 187.5 L156 190 C152 191 148 191 144 190Z"/>
      </g>

      <!-- earrings -->
      <g class="m-earring">
        <path fill="none" stroke="#f0b98a" stroke-width="1.2" d="M101 150 L101 168"/>
        <path fill="#e0154f" d="M101 166 L96 174 L101 182 L106 174Z"/>
      </g>
      <g class="m-earring m-earring-r">
        <path fill="none" stroke="#f0b98a" stroke-width="1.2" d="M199 150 L199 168"/>
        <path fill="#e0154f" d="M199 166 L194 174 L199 182 L204 174Z"/>
      </g>

      <!-- hair, front layer: side-swept bangs and face-framing locks -->
      <path class="m-lock-l" fill="url(#${u('hair')})" d="M112 88 C94 110 88 150 94 186 C98 214 92 240 80 262 C68 284 60 304 68 326 C72 338 84 344 92 336 C82 330 80 316 88 300 C100 278 112 254 112 222 C112 186 102 150 116 104Z"/>
      <path class="m-lock-r" fill="url(#${u('hair')})" d="M188 88 C206 110 212 150 206 186 C202 214 208 240 220 262 C232 284 240 304 232 326 C228 338 216 344 208 336 C218 330 220 316 212 300 C200 278 188 254 188 222 C188 186 198 150 184 104Z"/>
      <path class="m-bangs" fill="url(#${u('hair')})" d="M128 42 C162 36 198 50 208 88 C212 104 210 120 202 134 C198 118 190 106 180 100 C184 110 184 120 180 128 C172 110 158 100 144 98 C148 106 148 114 144 120 C138 106 128 98 116 98 C112 104 108 112 106 122 C102 104 102 88 108 72 C112 58 118 48 128 42Z"/>
      <path fill="url(#${u('hairhi')})" opacity=".75" d="M132 48 C156 44 182 52 196 70 C178 60 156 56 138 58Z"/>
      <path fill="none" stroke="#8a2550" stroke-width="1.3" stroke-linecap="round" opacity=".85" d="M140 52 C164 58 184 74 194 100 M124 56 C116 70 112 86 112 100 M100 150 C96 190 100 220 90 256 M200 150 C204 190 200 220 210 256"/>
      <path fill="none" stroke="#c0466f" stroke-width="1" stroke-linecap="round" opacity=".55" d="M152 50 C170 56 186 70 194 88 M86 290 C80 304 78 316 82 326 M214 290 C220 304 222 316 218 326"/>

      <!-- a red rose in her hair -->
      <g class="m-rose">
        <circle cx="198" cy="76" r="13" fill="#b0103f"/>
        <path fill="none" stroke="#ff6f99" stroke-width="1.6" stroke-linecap="round" d="M198 70 C204 70 206 78 200 80 C194 82 192 74 198 72 M190 74 C192 64 206 64 208 74 M188 80 C190 90 206 92 210 80"/>
        <path fill="#2e5a3a" d="M186 86 C180 92 178 98 182 100 C186 96 188 92 186 86Z"/>
      </g>
    </g>
  </g>
</svg>`;
}

module.exports = { mascotSvg };
