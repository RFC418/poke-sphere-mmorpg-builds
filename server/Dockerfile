FROM ubuntu:24.04

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl unzip libfontconfig1 \
    && rm -rf /var/lib/apt/lists/*

# Replace 4.3-stable with your exact Godot 4 version
ARG GODOT_VERSION="4.3-stable"
RUN curl -L -o templates.tpz \
    "https://github.com/godotengine/godot/releases/download/${GODOT_VERSION}/Godot_v${GODOT_VERSION}_export_templates.tpz" \
    && unzip -j templates.tpz "templates/linux_release.x86_64" -d /app/ \
    && rm templates.tpz \
    && chmod +x /app/linux_release.x86_64

WORKDIR /app
# Rename your .pck to match the binary name so Godot auto-loads it
COPY server.pck /app/linux_release.pck

EXPOSE 10000
CMD ["/app/linux_release.x86_64", "--headless"]
