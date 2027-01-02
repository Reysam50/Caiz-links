#!/bin/bash
# Caiz Links Installer
# Detects your Linux distribution + architecture and installs the latest release.
# Usage: chmod +x install.sh && ./install.sh   (or: curl -fsSL <url> | bash)

set -euo pipefail

REPO="Reysam50/Caiz-links"
APP_NAME="Caiz Links"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'
info()  { echo -e "${GREEN}[✓]${NC} $1"; }
warn()  { echo -e "${YELLOW}[!]${NC} $1"; }
error() { echo -e "${RED}[✗]${NC} $1"; exit 1; }

command -v curl >/dev/null 2>&1 || error "curl is required but not installed."

# --- Architecture check (assets ship amd64 / x86_64 only) ---
ARCH=$(uname -m)
if [ "$ARCH" != "x86_64" ] && [ "$ARCH" != "amd64" ]; then
    error "$APP_NAME currently ships only for x86_64/amd64. Your system is $ARCH."
fi

# --- Pick the package format for this distro ---
if command -v apt-get >/dev/null 2>&1; then
    PKG_MANAGER="deb";  info "Detected Debian/Ubuntu-based system."
elif command -v dnf >/dev/null 2>&1 || command -v yum >/dev/null 2>&1; then
    PKG_MANAGER="rpm";  info "Detected Fedora/RHEL-based system."
else
    PKG_MANAGER="appimage"; info "Detected other Linux distribution. Using AppImage."
fi

# --- Fetch latest release metadata ---
info "Fetching latest release information..."
LATEST_RELEASE=$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest") \
    || error "Could not reach the GitHub API. Check your network."

if [ -z "$LATEST_RELEASE" ] || echo "$LATEST_RELEASE" | grep -q '"message": "Not Found"'; then
    error "No published release found. Visit: https://github.com/$REPO/releases"
fi

VERSION=$(echo "$LATEST_RELEASE" | grep '"tag_name"' | head -n1 | sed -E 's/.*"([^"]+)".*/\1/')
info "Latest version: $VERSION"

# Resolve the real browser_download_url for an asset whose name ends with $1.
# Anchoring on the closing quote skips the matching .sig files automatically.
find_asset_url() {
    local suffix="$1" url
    url=$(echo "$LATEST_RELEASE" \
        | grep -oE "\"browser_download_url\": \"[^\"]*${suffix}\"" \
        | head -n 1 \
        | sed -E 's/.*"(https[^"]+)".*/\1/' || true)
    printf '%s' "$url"
}

if [ "$PKG_MANAGER" = "deb" ]; then
    URL=$(find_asset_url "_amd64.deb")
    [ -n "$URL" ] || error "No .deb asset in the latest release."
    TMP="/tmp/$(basename "$URL")"
    info "Downloading $(basename "$URL")..."
    curl -L --progress-bar -o "$TMP" "$URL" || error "Download failed."
    info "Installing $APP_NAME..."
    sudo dpkg -i "$TMP" || sudo apt-get install -f -y
    rm -f "$TMP"
    info "$APP_NAME installed. Launch from your app menu or run: caiz-links"

elif [ "$PKG_MANAGER" = "rpm" ]; then
    URL=$(find_asset_url "x86_64.rpm")
    [ -n "$URL" ] || error "No .rpm asset in the latest release."
    TMP="/tmp/$(basename "$URL")"
    info "Downloading $(basename "$URL")..."
    curl -L --progress-bar -o "$TMP" "$URL" || error "Download failed."
    info "Installing $APP_NAME..."
    if command -v dnf >/dev/null 2>&1; then sudo dnf install -y "$TMP"
    else sudo yum install -y "$TMP"; fi
    rm -f "$TMP"
    info "$APP_NAME installed. Launch from your app menu or run: caiz-links"

else
    URL=$(find_asset_url "_amd64.AppImage")
    [ -n "$URL" ] || error "No AppImage asset in the latest release."
    INSTALL_DIR="$HOME/.local/bin"
    mkdir -p "$INSTALL_DIR"
    TARGET="$INSTALL_DIR/caiz-links.AppImage"
    info "Downloading AppImage..."
    curl -L --progress-bar -o "$TARGET" "$URL" || error "Download failed."
    chmod +x "$TARGET"

    # Desktop entry so it shows in the app menu
    DESKTOP_DIR="$HOME/.local/share/applications"
    mkdir -p "$DESKTOP_DIR"
    cat > "$DESKTOP_DIR/caiz-links.desktop" <<EOF
[Desktop Entry]
Name=Caiz Links
Exec=$TARGET
Icon=caiz-links
Type=Application
Categories=Utility;
Terminal=false
EOF
    update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true

    info "$APP_NAME installed to $TARGET"
    case ":$PATH:" in
        *":$INSTALL_DIR:"*) ;;
        *) warn "Add $INSTALL_DIR to your PATH to run 'caiz-links.AppImage' directly." ;;
    esac
    warn "If the AppImage won't launch, install FUSE (e.g. 'sudo apt install libfuse2')."
fi

echo ""
info "🎉 Enjoy $APP_NAME!"
info "Updates are handled in-app, or re-run this script anytime. Repo: https://github.com/$REPO"