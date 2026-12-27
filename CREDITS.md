# Credits and licences

## X-Ray Mirror by Hashem Al-Ghaili
https://github.com/Hashem-Al-Ghaili/xray-mirror

The idea, the glow shading formula, and the way the skull is aligned to the tracked face are adapted from this project.

> MIT License
> 
> Copyright (c) 2026 Hashem Al-Ghaili
> 
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
> 
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
> 
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

## Anatomy (`male.*`, `female.*`): CC BY-SA 4.0

These four files are adapted works and are licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). If you share or change them, keep these credits and the same licence.

- **Z-Anatomy, the libre 3D atlas of anatomy** (CC BY-SA 4.0), https://github.com/Z-Anatomy/Models-of-human-anatomy, based on **BodyParts3D**, © The Database Center for Life Science (CC BY 4.0; CC BY-SA 2.1 Japan when Z-Anatomy adapted it). Cranial nerves partly from the University of Dundee, CAHID (CC BY 4.0).
- **Brain for Blender** by Anderson M. Winkler (CC BY-SA 3.0), https://brainder.org/research/brain-for-blender/
- **Kidneys**: Browne K., Schlehlein H., 3D Reference Organs, Human Reference Atlas (CC BY 4.0), https://humanatlas.io
- Packaged by **Svitylo 3D Anatomy Atlas**, data release 1.2.0, `@authorod/svitylo-3d-anatomy-data`
- **Female pelvis, bladder, uterus, ovaries and uterine tubes**: 3D Reference Organs, Visible Human Female, v1.3, Human Reference Atlas, HuBMAP (CC BY 4.0), https://github.com/hubmapconsortium/ccf-releases
- **Female body outline**: MakeHuman (CC0), via Open Anatomy 3D (CC BY 4.0), https://github.com/MervinR07/open-anatomy-3d

How the female body was made: the pelvis and the organs listed above are real female ones, scaled to a height of about 1.62 m. The skull, ribs, limbs, muscles, vessels and nerves are the male anatomy at 93% size with narrower shoulders and chest, and adapted to the wider pelvis. Finer differences between female and male skulls, muscles and vessels are not shown.

Changes made here: a selection of structures, simplified to about 375,000 triangles, some names shortened, new colours, and rigged to 46 moving segments. The source data has not had a full independent anatomical review.

## Tracking (`models/`, `vendor/`)
Google MediaPipe Tasks Vision 0.10.14 and the face, hand and pose landmarker models, Apache License 2.0, https://github.com/google-ai-edge/mediapipe
