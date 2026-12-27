# Riffle motion demo

The studio requires local artwork in `../assets/` and voice recordings in `../audio/`. These files are excluded from Git.

Run from apps/video/studio with Node 22.13+, npm ci, FFmpeg and the product dependencies installed at the repository root. Use a Python environment with NumPy and SciPy at ../dist/venv.

1. Run node prepare.mjs to collect the seven current catalog cards, published covers, editorial art, supplied banner and local fonts. Riffle’s current palette module controls the color of each card.
2. Run sh draft.sh to synthesize Flip from the shared cues, mix the two cached English recordings, render Riffle and mux the 60 fps review at ../dist/Riffle-Flip-v4.mp4. Use npm run dev for Studio. Riffle-Style preserves earlier designs.
3. Verify audio timing and loudness after export. The last 90 frames are static.

The reading and recall scenes use The Adventures of Sherlock Holmes, idea the-adventures-of-sherlock-holmes-v1-1. The playback preview combines the English setup and question from Sarvam Bulbul v4 Flash. Rendering makes no live synthesis request. Five intervening feed cards compress the time before recall. The Dictate interaction simulates the Sarvam transcription described by the product owner.

The Library preview combines seven catalog titles with nine titles from the banner. The additional jackets come from Standard Ebooks, listed in ../assets/preview/sources.txt. Progress is illustrative. The Gatsby ending comes directly from the last block of the catalog edition.

The phone shell adapts [Devices.css](https://github.com/picturepan2/devices.css) under the included MIT license. The end card animates twelve masked regions of the supplied banner. Its decorative books are separate from the seven titles in the current catalog. The Riffle icon was supplied by the owner. The [Sarvam wordmark](https://assets.sarvam.ai/assets/brand/logos/sarvam-wordmark-black.svg) is used unchanged.

## Final master

Run `sh final.sh` from this directory with the approved assets and lossless mix in public. It renders the Riffle composition at native 1920 × 1080, 60 fps, then muxes the stereo mix once as high-bitrate AAC. To rebuild the inputs from scratch, run the first three preparation commands in draft.sh before exporting. Run `sh verify-final.sh` to inspect stream metadata, measure loudness, check the closing hold and regenerate the half-second contact sheet.
