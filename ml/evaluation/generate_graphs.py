"""Generate graphs comparing Random Forest evaluation results."""

import csv
from pathlib import Path

import matplotlib.pyplot as plt
from matplotlib.ticker import PercentFormatter

# Locate the CSV relative to this script so it can run from any directory.
BASE_DIR = Path(__file__).resolve().parent
CSV_PATH = BASE_DIR / 'model_results.csv'
OUTPUT_DIR = BASE_DIR / 'graphs'


def load_results():
    # Read the evaluation results and convert the CSV values to numbers.
    with CSV_PATH.open(newline='') as file:
        rows = list(csv.DictReader(file))

    # Sort by dataset size so the graph connects points in the correct order.
    rows.sort(key=lambda row: int(row['dataset_size']))
    return rows


def create_graph(sizes, values, title, ylabel, filename, percentage=False):
    # Create a separate figure for each evaluation metric.
    fig, ax = plt.subplots(figsize=(9, 5))
    ax.plot(sizes, values, marker='o', linewidth=2)

    # Use a logarithmic X-axis because dataset sizes vary substantially.
    ax.set_xscale('log')
    ax.set_xticks(sizes)
    ax.set_xticklabels([f'{size:,}' for size in sizes])
    ax.set_xlabel('Total dataset size (examples)')
    ax.set_ylabel(ylabel)
    ax.set_title(title)
    ax.grid(True, alpha=0.3)
    ax.margins(x=0.09, y=0.25)

    # Display accuracy as a percentage while retaining decimals in the CSV.
    if percentage:
        ax.yaxis.set_major_formatter(PercentFormatter(xmax=1, decimals=1))

    # Label each point with its exact evaluation result.
    for size, value in zip(sizes, values):
        label = f'{value:.2%}' if percentage else f'{value:.4f}'
        ax.annotate(label, (size, value), xytext=(0, 9),
                    textcoords='offset points', ha='center', fontsize=9)

    # Save a high-resolution image for the final capstone presentation.
    fig.tight_layout()
    output_path = OUTPUT_DIR / filename
    fig.savefig(output_path, dpi=300, bbox_inches='tight')
    plt.close(fig)
    print(f'Saved {output_path}')


def main():
    # Load the experiment results and create the output directory.
    rows = load_results()
    OUTPUT_DIR.mkdir(exist_ok=True)
    sizes = [int(row['dataset_size']) for row in rows]

    # Extract each metric from the CSV.
    accuracy = [float(row['synthetic_test_accuracy']) for row in rows]
    roc_auc = [float(row['synthetic_test_roc_auc']) for row in rows]
    brier = [float(row['synthetic_test_brier_score']) for row in rows]

    # Generate the three evaluation graphs.
    create_graph(sizes, accuracy, 'Random Forest Test Accuracy',
                 'Accuracy (%)', 'accuracy.png', percentage=True)
    create_graph(sizes, roc_auc, 'Random Forest ROC AUC',
                 'ROC AUC', 'roc_auc.png')
    create_graph(sizes, brier, 'Random Forest Brier Score (Lower Is Better)',
                 'Brier Score', 'brier_score.png')


if __name__ == '__main__':
    main()
