#!/bin/sh
# compiles the model and puts it where everything reads it
set -eu
cd "$(dirname "$0")/../model"
PATH="${CARGO_BIN:-/opt/homebrew/opt/rustup/bin}:$PATH"
cargo build --release
cp target/wasm32-unknown-unknown/release/papillon.wasm ../public/air.wasm
ls -l ../public/air.wasm | awk '{ print $5 " bytes" }'
