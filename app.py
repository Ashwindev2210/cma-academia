import os
import webbrowser
from threading import Timer

from academia import create_app

if __name__ == "__main__":
    app = create_app()
    port = int(os.getenv("PORT", "5050"))
    if os.getenv("OPEN_BROWSER") == "1":
        Timer(1.3, webbrowser.open, args=[f"http://127.0.0.1:{port}"]).start()
    app.run(host="127.0.0.1", port=port, debug=False, use_reloader=False)
