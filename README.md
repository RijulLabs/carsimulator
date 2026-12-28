# City Drive — Open World Car Simulator

A browser-based 3D driving sandbox built with Three.js and cannon-es. It runs as a static site; no build step is required.

## World
- Procedurally generated city blocks with varied multi-storey buildings, windows, shopfronts, balconies and rooftop details.
- Roads, lane markings, sidewalks, landscaped parks, trees and streetlights.
- Hospital, police station and an airport with runway, terminal, control tower and animated aircraft.
- Pedestrians and AI traffic vehicles moving through the city.
- Traffic signals with alternating right-of-way and AI stop behaviour.

## Driving and physics
- Dynamic rigid-body player vehicle with gravity, engine force, braking/reverse, steering torque, lateral tyre-grip approximation and handbrake sliding.
- Collisions against building, road, sidewalk, boundary and traffic-vehicle colliders.
- AI traffic vehicles also have rigid bodies and can collide with the player and each other.
- This is an arcade-oriented rigid-body driving model, not a licensed vehicle simulation or a full suspension/tire telemetry model.

## Graphics
- ACES filmic tone mapping, soft shadows, SSAO, clearcoat, procedural surface detail, planar road reflection, volumetric fog, temporal motion trails and emissive bloom.
- High Graphics toggle lets the player trade performance for higher resolution shadows and stronger effects.

## Controls
- **W / Up:** throttle
- **S / Down:** brake, then reverse
- **A / Left, D / Right:** steer
- **Space:** handbrake
- **C:** switch cockpit / chase camera
- **L:** headlights
- **R:** reset the car
- **Mouse drag:** orbit the chase camera
- **Mouse wheel:** zoom

## Run
Open `index.html` through a local static web server or the published GitHub Pages site. Three.js and cannon-es are loaded from jsDelivr, so an internet connection is required.
