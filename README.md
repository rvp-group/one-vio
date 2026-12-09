<div align="center">

<h1>One-VIO</h1>

<h3>Intrinsics and Extrinsics Calibration-Free<br>Learned Visual-Inertial Odometry for Any Lens</h3>

**Luca&nbsp;Di&nbsp;Giammarino**&emsp;&emsp;**Emanuele&nbsp;Giacomini**

Sapienza University of Rome

<br>

<a href="https://rvp-group.github.io/one-vio/#demo"><img src="https://img.shields.io/badge/Interactive_demo-2C64B0?style=for-the-badge" alt="Interactive demo" width="224"></a>&nbsp;&nbsp;<a href="https://rvp-group.github.io/one-vio/"><img src="https://img.shields.io/badge/Project_page-1E1E1E?style=for-the-badge" alt="Project page" width="174"></a>&nbsp;&nbsp;<a href="https://arxiv.org/abs/2612.12068"><img src="https://img.shields.io/badge/arXiv-2612.12068-B31B1B?style=for-the-badge" alt="arXiv 2612.12068" width="235"></a>

<br>

Code, lens prior, training renders coming soon.

</div>

<br>

<p align="center"><img src="docs/static/fig/teaser.webp" alt="Tracked sequences per dataset with the official, a nominal, and no calibration, and the intrinsics One-VIO estimates without calibration for seven cameras from 77 to 195 degrees." width="100%"></p>

**Calibration-free visual-inertial odometry for any lens.** Without calibration, One-VIO tracks most sequences of every dataset, whereas each of nine visual-inertial systems fails on most held-out sequences. Left: tracked sequences with the official and a nominal calibration. Right: straight 3D lines (red) projected through the intrinsics that One-VIO estimates without calibration for seven cameras from 77° to 195°. Platform photos from the UZH-FPV, 4Seasons, LaMAria, and TUM-VI papers.

## Abstract

Visual-inertial odometry requires the camera intrinsics and the extrinsics to an inertial measurement unit (IMU), which are often unknown or outdated. Learned odometry usually assumes a calibrated pinhole camera, and classical systems need initial values for both. We present One-VIO, a learned visual-inertial odometry that starts without intrinsics or extrinsics and estimates them online, for any lens. It tracks the unrectified images through one camera model valid beyond 180°. A lens prior learned from over ten thousand real lens calibrations reduces the ambiguity between focal length and distortion. Since the camera and the IMU rotate by the same angle, the gyroscope constrains the focal length before the camera-IMU rotation is known. An inertial back-end then estimates the rotation, lever arm, and time offset from identity. With the official calibration, One-VIO is as accurate as the best visual-inertial systems on most of the seven datasets and fails on fewer sequences than any of them. Without calibration, it tracks more than twice as many held-out sequences as the best of them and ranks among the most accurate even against systems given the official calibration.

## Citation

```bibtex
@misc{digiammarino2026onevio,
  title         = {One-VIO: Intrinsics and Extrinsics Calibration-Free Learned Visual-Inertial Odometry for Any Lens},
  author        = {Di Giammarino, Luca and Giacomini, Emanuele},
  year          = {2026},
  eprint        = {2612.12068},
  archivePrefix = {arXiv},
  primaryClass  = {cs.CV}
}
```
